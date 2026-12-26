import http from 'http';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { ensureSchema, pool } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { simulator } from './engine/simulator.js';
import { redisClient, redisPub, redisSub } from './redis/index.js';
import { authRouter } from './routes/auth.js';
import { matchesRouter } from './routes/matches.js';
import { WebSocketHub } from './ws/hub.js';
import { createApp } from './app.js';

async function bootstrap() {
  // 1. Ensure PostgreSQL schema & automatic seed (admin + demo match)
  await ensureSchema();
  await seedDatabase();

  // 2. Configure Express application
//   const app = express();
  const app = createApp();

  app.use(cors());
  app.use(express.json());
  

  // 1. GET /api/health -> 200 OK { "status": "ok" }
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/matches', matchesRouter);

  // Global error handler
  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('[HTTP Error]', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  );

  // 3. Attach native `ws` server to the same HTTP server/port
  const server = http.createServer(app);
  const wsHub = new WebSocketHub(server);

  server.listen(config.PORT, () => {
    console.log(`[Krikbuzz Live] HTTP & WebSocket server listening on port ${config.PORT}`);
    // 4. Start continuous simulator for match "demo" (< 3s cadence)
    simulator.start('demo', config.SIMULATOR_INTERVAL_MS);
    console.log(
      `[Krikbuzz Live] Continuous simulator active for match "demo" (${config.SIMULATOR_INTERVAL_MS}ms)`
    );
  });

  const shutdown = async () => {
    console.log('\n[Krikbuzz Live] Shutting down gracefully...');
    simulator.stop('demo');
    wsHub.close();
    server.close();
    await Promise.allSettled([
      pool.end(),
      redisPub.quit(),
      redisSub.quit(),
      redisClient.quit(),
    ]);
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('[Krikbuzz Live] Fatal startup error:', err);
  process.exit(1);
});