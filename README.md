# Krikbuzz Live — Real-Time Cricket Match Centre

Real-time cricket match centre with replay-safe WebSockets, PostgreSQL/Redis telemetry, Gemini AI commentary & moderation, over predictions, and an offline PWA.

Built with **TypeScript, Node.js, Express, native `ws`, PostgreSQL (Drizzle ORM), Redis (`ioredis`), Next.js App Router, Tailwind CSS, and Gemini 2.5 Flash**.

- **Live Frontend (Vercel):** Configure `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` in your Vercel project.
- **Live Backend (Render):** `https://krikbuzz-izki.onrender.com`
- **Architecture Docs:** [ARCHITECTURE.md](./ARCHITECTURE.md)

## Setup

### Prerequisites
- Node.js 20+
- Docker & Docker Compose v2 (for local PostgreSQL/Redis)
- Hosted credentials for cloud deployment: Render PostgreSQL (`DATABASE_URL`) and Upstash Redis (`REDIS_URL` with `rediss://`)

### Local Development
```bash
# 1. Start local PostgreSQL (5433) and Redis (6380)
docker compose up -d

# 2. Configure and start the backend (port 4000)
cd server
cp .env.example .env
npm install
npm run dev

# 3. Configure and start the frontend (port 3000)
cd ../client
cp .env.example .env.local
npm install
npm run dev
```

### Production Build Notes
- **Render (`server/`):** Root Directory `server`, Build Command `npm ci --include=dev && npm run build`, Start Command `npm start` (`node dist/index.js`).
- **Vercel (`client/`):** Root Directory `client`, set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL`, then redeploy.

## `.env.example`

### `server/.env.example`
```env
NODE_ENV=development
PORT=4000
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/krikbuzz
REDIS_URL=redis://localhost:6380
JWT_SECRET=replace-with-a-long-random-secret
CORS_ORIGIN=http://localhost:3000
SIMULATOR_INTERVAL_MS=2500
GEMINI_API_KEY=
```

### `client/.env.example`
```env
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_WS_URL=ws://localhost:4000
```

## Test Logins

Seeded demo accounts are created by `server/src/db/seed.ts` (confirm exact emails/passwords in that file before sharing; rotate before any non-demo exposure):

| Role | Identifier | Password Source | Intended Flow |
| :--- | :--- | :--- | :--- |
| Demo Fan | Seeded fan account (see `src/db/seed.ts`) | Seeded local/demo credential | Live view, fan chat, over predictions |
| Admin / Moderator | Seeded admin account (see `src/db/seed.ts`) | Seeded local/demo credential | Match controls, moderation actions |
| Guest / Demo Token | UI "Demo Fan Login" button | Issued by auth endpoint | Quick read/WS smoke test |

## Feature Status

| Feature | Status | Notes |
| :--- | :--- | :--- |
| Continuous `"demo"` match simulator | Live | Runs on Render backend; tune `SIMULATOR_INTERVAL_MS` |
| REST API & JWT auth | Live | Mounted under `server/src/routes/`; bare `GET /` returns `Cannot GET /` |
| WebSocket live updates & fan chat | In verification | Confirm `wss://` handshake and CORS origin on Vercel |
| PostgreSQL persistence & seeding | Live | SSL enabled for Render PostgreSQL (`ensureSchema`) |
| Upstash Redis TLS telemetry | Live | Uses `rediss://` with `ioredis` error handling |
| Gemini AI commentary & moderation | Planned / Optional | Wire `GEMINI_API_KEY` when enabling AI endpoints |
| Offline PWA & over predictions | Partial | Next.js PWA shell present; verify offline cache & scoring |

## AI Usage Log

- **Architecture & Deployment Docs:** Drafted `ARCHITECTURE.md` and `README.md` structure, topology diagrams, data-model summary, and trade-offs with AI assistance; all env vars, build commands, and file paths were cross-checked against the repo.
- **Debugging & Hardening:** Used AI to diagnose TypeScript `@types/*` build failures, Render PostgreSQL SSL (`code: 28000`), and Upstash `rediss://` / `EPIPE` handling; final code changes and deploys were verified in Render/Vercel logs.