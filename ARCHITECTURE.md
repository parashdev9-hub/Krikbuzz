# Krikbuzz Live Architecture

## Overview

Krikbuzz Live is a monorepo live-cricket application split into a Next.js frontend (`client/`) and a TypeScript Express + WebSocket backend (`server/`), backed by PostgreSQL for persistent state and Redis for pub/sub, caching, or queue coordination.

- **Frontend (`client/`):** Next.js App Router application deployed on Vercel.
- **Backend (`server/`):** Node.js/TypeScript HTTP + WebSocket server (`src/index.ts`, `src/app.ts`, `src/ws/hub.ts`) deployed on Render (`https://krikbuzz-izki.onrender.com`).
- **Database:** Managed PostgreSQL on Render, initialized/verified on startup (`ensureSchema`) and populated via `src/db/seed.ts`.
- **Cache / PubSub:** Redis hosted on Upstash (`rediss://` TCP TLS connection) consumed by `ioredis`.

## System Topology

```text
Browser (Vercel App)
  ├── HTTPS REST ───────────▶ Render Web Service (Express, dist/index.js)
  │                               ├── pg-pool (SSL) ───────▶ Render PostgreSQL
  │                               ├── ioredis (TLS) ───────▶ Upstash Redis
  │                               └── Simulator Loop ──────▶ Match "demo" (e.g. 2500ms)
  └── WSS (WebSocket) ────────▶ Render Web Service (ws hub)



# Krikbuzz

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




# Layout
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


# Runtime & Data Flow
## Bootstrap:
npm start runs node dist/index.js. The server loads environment configuration, verifies PostgreSQL schema/connectivity with SSL enabled (ensureSchema), initializes the Upstash Redis client over TLS (rediss://), attaches the WebSocket hub, and starts the continuous simulator for match "demo".
## REST & Auth: Client requests target NEXT_PUBLIC_API_URL for match listings, commentary, leaders, and JWT-authenticated routes (src/routes/auth.ts, src/routes/matches.ts).
## Realtime WebSockets: Clients connect via wss:// to NEXT_PUBLIC_WS_URL (appending a sub-path only if src/ws/hub.ts mounts one) to receive live ball ticks and chat broadcasts.
# Requirements & Edge Cases
Requirement / Case | How the System Handles It |   Operational Guardrail

TypeScript Build & TypesBuild with npm ci --include=dev && npm run build (tsc --noEmit && tsc); start with npm start (node dist/index.js).Keep @types/express, @types/cors, @types/bcryptjs, @types/jsonwebtoken, and @types/ws in devDependencies; never run npm run dev in production.

PostgreSQL SSL (code: 28000)Enable SSL on pg-pool connections for hosted Render PostgreSQL during ensureSchema and runtime queries.Keep DATABASE_URL on Render only; version migrations and src/db/seed.ts in Git.

Redis TLS & EPIPE  Connect ioredis using Upstash's rediss:// TCP TLS URL and attach an error event listener so socket drops do not crash the process.Never use redis-cli strings or localhost URLs; tune SIMULATOR_INTERVAL_MS to protect free command quotas.

Root GET / Behavior  Mount API, auth, and health routes in src/app.ts; keep public client origin wired via NEXT_PUBLIC_API_URL.Cannot GET / at the bare domain root is expected when no root handler exists; verify /health or /api/*.

CORS Policy Restrict browser cross-origin access in src/app.ts to the deployed frontend origin.Explicitly allow https://<project>.vercel.app and avoid wildcard origins with credentials.

JWT Authentication Issue and verify bearer tokens in src/routes/auth.ts and src/middleware/auth.ts using JWT_SECRET.Generate a strong production secret; never expose JWT_SECRET in Vercel.

Free-Tier Cold Starts Handle initial request latency and WebSocket reconnects gracefully on Render Free spin-down.Redeploy Vercel whenever NEXT_PUBLIC_* values change so Next.js rebuilds inlined env vars.

# Environment Variables

Frontend (client/ on Vercel)
Only public client-safe variables are configured on Vercel:
Variable Purpose Example
NEXT_PUBLIC_API_URL  Backend HTTPS origin https://krikbuzz-izki.onrender.com
NEXT_PUBLIC_WS_URL   Backend WebSocket origin  wss://krikbuzz-izki.onrender.com


# Backend (server/ on Render)

## Variable  Purpose  Notes

DATABASE_URL Render PostgreSQL connection string SSL-enabled production URL

REDIS_URLUpstash TCP TLS connection stringMust use rediss://

JWT_SECRETJWT signing secretRandom production value

NODE_ENV  Runtimeenvironment  production 

SIMULATOR_INTERVAL_MS Match "demo" tick interval E.g., 2500; watch free Redis quota

PORT  HTTP listen port  Injected by Render (local fallback 4000)

# Build & Deployment Notes

Vercel (client/): Set Root Directory to client, configure NEXT_PUBLIC_API_URL and NEXT_PUBLIC_WS_URL, and trigger a redeploy after env edits.

Render (server/): Set Root Directory to server, Build Command to npm ci --include=dev && npm run build, and Start Command to npm start.

Verification: Confirm Render logs report HTTP & WebSocket server listening on port 4000, Continuous simulator active for match "demo", and Your service is live, then verify REST/WS traffic from the Vercel app.

