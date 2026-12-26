# Krikbuzz Live Architecture

## Overview

Krikbuzz Live is a monorepo real-time cricket match centre split into a Next.js App Router PWA frontend (`client/`) and a TypeScript Express + WebSocket backend (`server/`), using PostgreSQL for durable state and Redis for pub/sub, caching, and simulator coordination.

- **Frontend (`client/`):** Next.js App Router application deployed on Vercel.
- **Backend (`server/`):** Node.js/TypeScript HTTP + WebSocket server (`src/index.ts`, `src/app.ts`, `src/ws/hub.ts`) deployed on Render (`https://krikbuzz-izki.onrender.com`).
- **Database:** Managed PostgreSQL on Render with SSL enabled, verified/initialized on startup (`ensureSchema`) and seeded via `src/db/seed.ts`.
- **Cache / PubSub:** Redis hosted on Upstash (`rediss://` TCP TLS connection) consumed by `ioredis`.

## System Topology

```text
Browser (Vercel App: client/)
  ├── HTTPS REST ───────────▶ Render Web Service (Express, dist/index.js)
  │                               ├── pg-pool (SSL) ───────▶ Render PostgreSQL
  │                               ├── ioredis (TLS) ───────▶ Upstash Redis
  │                               └── Simulator Loop ──────▶ Match "demo" (2500ms)
  └── WSS (WebSocket) ────────▶ Render Web Service (ws hub)
```

## Application Working Tree

```text
Krikbuzz Live Runtime Tree
├── User Browser (Vercel Frontend: client/)
│   ├── UI Tabs & Actions
│   │   ├── Live & Card ─────────▶ Initial fetch + live ball/score updates
│   │   ├── Fan Chat ────────────▶ Realtime chat messages over WS
│   │   ├── Ask Match ───────────▶ Query/match endpoints via HTTPS API
│   │   └── Leaders ─────────────▶ Standings/leaderboard reads via HTTPS API
│   └── Auth Entrypoints
│       ├── Demo Fan Login ──────▶ Token/session flow via auth routes
│       └── Sign In ─────────────▶ Credential check + JWT issuance
│
└── Backend Host (Render Web Service: krikbuzz-izki.onrender.com)
    ├── Bootstrap (dist/index.js)
    │   ├── Load env (PORT, NODE_ENV, JWT_SECRET, DATABASE_URL, REDIS_URL)
    │   ├── ensureSchema() ──────▶ Verify/create DB schema (SSL enabled)
    │   ├── Redis Client ──────────▶ ioredis over TLS (rediss://) + error handler
    │   ├── Express App (app.ts) ──▶ CORS allowlist + /api & auth/match routes
    │   ├── WebSocket Hub (ws/) ───▶ Upgrade/broadcast live ball & chat events
    │   └── Simulator Loop ────────▶ Continuous ticks for match "demo"
    │
    ├── Persistent Store (Render PostgreSQL)
    │   ├── Match & commentary history
    │   ├── Users & seeded demo records (src/db/seed.ts)
    │   └── Durable state across restarts
    │
    └── Ephemeral Layer (Upstash Redis)
        ├── Pub/Sub & fan-out coordination
        └── Cache / short-lived simulator state
```

## Repository Layout

```text
.
├── client/                  # Next.js frontend (Vercel root directory)
│   └── src/app/             # App Router pages and UI views
├── server/                  # Express + WS backend (Render root directory)
│   └── src/
│       ├── app.ts           # Express app, CORS, route mounting
│       ├── index.ts         # HTTP server, WS upgrade/hub, startup bootstrap
│       ├── db/              # Pool setup, schema check, seed script
│       ├── middleware/      # Auth / JWT middleware
│       ├── routes/          # Auth and match endpoints
│       └── ws/              # WebSocket broadcast hub
├── README.md
└── ARCHITECTURE.md
```

## Data Model

Exact column names and DDL types should be verified against `server/src/db/` and the Drizzle schema before running migrations.

```text
users (1) ────< chat_messages (N) >──── (1) matches
users (1) ────< over_predictions (N) >─ (1) matches
matches (1) ──< deliveries (N)
matches (1) ──< leaderboard_entries (N) >─ (1) users
```

| Entity | Role | Key Fields & Relations | Storage |
| :--- | :--- | :--- | :--- |
| `users` | Accounts, roles (`fan` / `admin`), hashed credentials | `id`, `email`, `password_hash`, `display_name`, `role`, `created_at` | PostgreSQL |
| `matches` | Match metadata, teams, status, simulator flag | `id`, `slug` (e.g. `demo`), `title`, `status`, `current_score`, `updated_at` | PostgreSQL |
| `deliveries` | Ball-by-ball events, replay sequence, AI commentary | `id`, `match_id` (FK), `seq_no` (unique per match), `over_ball`, `runs`, `is_wicket`, `commentary`, `created_at` | PostgreSQL |
| `chat_messages` | Fan chat room entries and moderation status | `id`, `match_id` (FK), `user_id` (FK), `body`, `flagged`, `created_at` | PostgreSQL |
| `over_predictions` | User over outcome picks and scoring | `id`, `match_id` (FK), `user_id` (FK), `over_no`, `prediction`, `points_awarded` | PostgreSQL |
| `leaderboard_entries` | Aggregated standings per match/season | `match_id` (FK), `user_id` (FK), `points`, `accuracy_pct` | PostgreSQL |
| Redis keys (ephemeral) | Pub/sub channels, replay cursor cache, rate/lock keys | `match:{slug}:latest`, `ws:broadcast:{slug}`, `sim:lock:{slug}` | Upstash Redis |

## Runtime & Data Flow

1. **Bootstrap:** `npm start` runs `node dist/index.js`. The server loads environment variables, verifies PostgreSQL connectivity/schema with SSL (`ensureSchema`), initializes the Upstash Redis client over TLS (`rediss://`), attaches the WebSocket hub, and starts the continuous simulator for match `"demo"`.
2. **REST & Auth:** Client requests hit `NEXT_PUBLIC_API_URL` for match listings, commentary, leaders, and JWT-authenticated actions (`src/routes/auth.ts`, `src/routes/matches.ts`).
3. **Realtime WebSockets:** Clients open a `wss://` connection to `NEXT_PUBLIC_WS_URL` (appending a sub-path only if `src/ws/hub.ts` defines one) to receive live ball ticks, replay-safe sequence IDs, and chat events.

## Requirements & Edge Cases

| Requirement / Case | How the System Handles It | Operational Guardrail |
| :--- | :--- | :--- |
| **TypeScript Build & Types** | Build with `npm ci --include=dev && npm run build` (`tsc --noEmit && tsc`); start with `npm start` (`node dist/index.js`). | Keep `@types/express`, `@types/cors`, `@types/bcryptjs`, `@types/jsonwebtoken`, and `@types/ws` in `devDependencies`; never run `npm run dev` in production. |
| **PostgreSQL SSL (`code: 28000`)** | Enable SSL on `pg-pool` connections for hosted Render PostgreSQL during `ensureSchema` and runtime queries. | Keep `DATABASE_URL` on Render only; version migrations and `src/db/seed.ts` in Git. |
| **Redis TLS & `EPIPE`** | Connect `ioredis` using Upstash's `rediss://` TCP TLS URL and attach an `error` event listener so socket drops do not crash the process. | Never use `redis-cli` commands or `localhost` URLs; tune `SIMULATOR_INTERVAL_MS` to protect free command quotas. |
| **Root `GET /` Behavior** | Mount API, auth, and health routes in `src/app.ts`; keep public client origin wired via `NEXT_PUBLIC_API_URL`. | `Cannot GET /` at the bare root is expected if no root handler is defined; verify `/health` or `/api/*`. |
| **CORS Policy** | Restrict browser cross-origin access in `src/app.ts` to the deployed frontend origin. | Explicitly allow `https://<project>.vercel.app`; avoid wildcard origins with credentials. |
| **JWT Authentication** | Issue and verify bearer tokens in `src/routes/auth.ts` and `src/middleware/auth.ts` using `JWT_SECRET`. | Rotate a strong production secret; never expose `JWT_SECRET` in Vercel. |
| **Free-Tier Cold Starts** | Handle initial request latency and WebSocket reconnects on Render Free spin-down. | Redeploy Vercel after changing `NEXT_PUBLIC_*` variables so inlined builds update. |

## Trade-Offs

- **Render Free Web Service + Vercel vs. Always-On VPS:** Zero-cost hosting fits a 30-day evaluation window, at the cost of cold starts (~15-60s after idle) and single-instance WebSocket state (`WEB_CONCURRENCY=1`).
- **Upstash Redis (`rediss://`) vs. Render Key Value:** Upstash gives more headroom for a 30-day run without spending the single free Render Key Value slot, while requiring TLS (`rediss://`) and command-budget awareness during continuous simulation.
- **Continuous `"demo"` Simulator vs. External Cricket API:** Guarantees deterministic end-to-end demos without paid sports-feed keys, but requires throttling `SIMULATOR_INTERVAL_MS` so free Redis limits are not exhausted.
- **Native `ws` + `ioredis` vs. Managed Realtime (Pusher/Ably):** Keeps protocol control and replay sequencing in-house, but requires explicit reconnect backoff and origin checks.

## Environment Variables

### Frontend (`client/` on Vercel)

| Variable | Purpose | Example |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | Backend HTTPS origin | `https://krikbuzz-izki.onrender.com` |
| `NEXT_PUBLIC_WS_URL` | Backend WebSocket origin | `wss://krikbuzz-izki.onrender.com` |

### Backend (`server/` on Render)

| Variable | Purpose | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | Render PostgreSQL connection string | SSL-enabled production URL |
| `REDIS_URL` | Upstash TCP TLS URL | Must use `rediss://` |
| `JWT_SECRET` | Token signing key | Random production value |
| `NODE_ENV` | Runtime mode | `production` |
| `SIMULATOR_INTERVAL_MS` | Match `"demo"` tick interval | E.g., `2500`; monitor free Redis quota |
| `PORT` | Listen port | Injected by Render (local fallback `4000`) |

## Build & Deployment Notes

- **Vercel (`client/`):** Root Directory `client`, set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL`, then redeploy.
- **Render (`server/`):** Root Directory `server`, Build Command `npm ci --include=dev && npm run build`, Start Command `npm start`.
- **Verification:** Confirm Render logs show `HTTP & WebSocket server listening on port 4000`, `Continuous simulator active for match "demo"`, and `Your service is live`, then verify REST/WS traffic from Vercel.