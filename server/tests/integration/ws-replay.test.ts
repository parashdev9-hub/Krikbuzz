import http from 'http';
import { AddressInfo } from 'net';
import request from 'supertest';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { ensureSchema, pool } from '../../src/db/index.js';
import { resetDemoMatch, seedDatabase } from '../../src/db/seed.js';
import { redisClient, redisPub, redisSub } from '../../src/redis/index.js';
import { WebSocketHub } from '../../src/ws/hub.js';

describe('WebSocket 50-Client Fan-Out & Reconnect Replay', () => {
  let server: http.Server;
  let wsHub: WebSocketHub;
  let baseUrl = '';
  let adminToken = '';

  beforeAll(async () => {
    await ensureSchema();
    await seedDatabase();
    await resetDemoMatch('demo');

    const app = createApp();
    server = http.createServer(app);
    wsHub = new WebSocketHub(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;

    const login = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: 'admin@krikbuzz.live', password: 'admin123' });
    adminToken = login.body.token;
  });

  afterAll(async () => {
    wsHub.close();
    server.close();
    await Promise.allSettled([pool.end(), redisPub.quit(), redisSub.quit(), redisClient.quit()]);
  });

  it('delivers balls to 50 clients <1s and replays missed balls with zero duplicates', async () => {
    const matchesRes = await request(baseUrl).get('/api/matches');
    const demoMatch = matchesRes.body.matches?.find((m: { id: string; lastSeq?: number }) => m.id === 'demo');
    const baselineSeq: number = demoMatch?.lastSeq ?? 0;
    const targetSeq = baselineSeq + 1;

    const sockets: WebSocket[] = [];
    const receivedByClient: number[][] = [];

    // Attach message listeners BEFORE awaiting open so replay/live frames are never missed
    const openPromises = Array.from({ length: 50 }, (_, i) => {
      const ws = new WebSocket(`${baseUrl.replace('http', 'ws')}/ws?matchId=demo&since=${baselineSeq}`);
      sockets.push(ws);
      receivedByClient.push([]);

      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') {
          receivedByClient[i].push(msg.seq);
        }
      });

      return new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });
    });

    await Promise.all(openPromises);

    const start = Date.now();
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        action: 'step',
        delivery: { runsBatter: 4, runsExtras: 0, extraType: 'none', isWicket: false },
      });

    await Promise.all(
      receivedByClient.map(
        (list, i) =>
          new Promise<void>((resolve, reject) => {
            if (list.includes(targetSeq)) return resolve();
            const timer = setTimeout(() => reject(new Error(`Client ${i} timed out`)), 1500);
            const interval = setInterval(() => {
              if (list.includes(targetSeq)) {
                clearTimeout(timer);
                clearInterval(interval);
                resolve();
              }
            }, 10);
          })
      )
    );

    expect(Date.now() - start).toBeLessThan(1000);

    // Disconnect client 0, emit 3 more balls, reconnect with ?since=<targetSeq>
    sockets[0].close();
    await new Promise((r) => setTimeout(r, 100));

    for (let i = 0; i < 3; i++) {
      await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          action: 'step',
          delivery: { runsBatter: 1, runsExtras: 0, extraType: 'none', isWicket: false },
        });
    }

    const replayedSeqs: number[] = [];
    const reconnectWs = new WebSocket(
      `${baseUrl.replace('http', 'ws')}/ws?matchId=demo&since=${targetSeq}`
    );
    reconnectWs.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') replayedSeqs.push(msg.seq);
    });
    await new Promise<void>((resolve) => reconnectWs.once('open', () => resolve()));

    await new Promise((r) => setTimeout(r, 400));
    expect(replayedSeqs.slice(0, 3)).toEqual([
      targetSeq + 1,
      targetSeq + 2,
      targetSeq + 3,
    ]);
    expect(new Set(replayedSeqs).size).toBe(replayedSeqs.length);

    reconnectWs.close();
    sockets.slice(1).forEach((ws) => ws.close());
  });
});