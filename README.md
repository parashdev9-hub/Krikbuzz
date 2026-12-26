<<<<<<< HEAD
# Krikbuzz
Real-time cricket match centre with replay-safe WebSockets, PostgreSQL/Redis telemetry, Gemini AI commentary &amp; moderation, over predictions, and an offline PWA.
=======
# Krikbuzz Live — Real-Time Cricket Match Centre

Full-stack real-time cricket broadcast platform built with **TypeScript, Node.js, Express, native `ws`, PostgreSQL (Drizzle ORM), Redis (`ioredis`), Next.js App Router, Tailwind CSS, and Gemini 2.5 Flash**.

---

## 1. Quick Start & Automated Verification

### Prerequisites
- Node.js 20+
- Docker & Docker Compose v2

### Start Infrastructure, Backend & Frontend
```bash
# 1. Start PostgreSQL (port 5433) and Redis (port 6380)
docker compose up -d

# 2. Start the Real-Time Backend & Match Simulator (port 4000)
cd server
cp .env.example .env   # ensure DATABASE_URL=:5433 and REDIS_URL=:6380
npm install
npm run dev

# 3. Start the Mobile-First Next.js Frontend (port 3000)
cd ../client
npm install
npm run dev
>>>>>>> 32506d5 (feat: add Krikbuzz Live backend, Next.js PWA client, and docs)
