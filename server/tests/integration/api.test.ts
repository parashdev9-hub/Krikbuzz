import http from 'http';
import request from 'supertest';
import { createApp } from '../../src/app.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureSchema, pool } from '../../src/db/index.js';
import { resetDemoMatch, seedDatabase } from '../../src/db/seed.js';
import { redisClient, redisPub, redisSub } from '../../src/redis/index.js';
import { WebSocketHub } from '../../src/ws/hub.js';

describe('Krikbuzz Live REST Contracts', () => {
  let server: http.Server;
  let wsHub: WebSocketHub;
  let fanToken = '';
  let adminToken = '';

  beforeAll(async () => {
    await ensureSchema();
    await seedDatabase();
    await resetDemoMatch('demo');

    const app = createApp();
    server = http.createServer(app);
    wsHub = new WebSocketHub(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
  });

  afterAll(async () => {
    wsHub.close();
    server.close();
    await Promise.allSettled([pool.end(), redisPub.quit(), redisSub.quit(), redisClient.quit()]);
  });

  it('GET /api/health returns 200 ok', async () => {
    const res = await request(server).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('signup, login, and RBAC on /simulate', async () => {
    const email = `fan_${Date.now()}@krikbuzz.live`;
    const signup = await request(server)
      .post('/api/auth/signup')
      .send({ email, password: 'password123', name: 'Test Fan' });
    expect(signup.status).toBe(201);
    expect(signup.body.user.role).toBe('fan');
    fanToken = signup.body.token;

    const fanSim = await request(server)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ action: 'step' });
    expect(fanSim.status).toBe(403);

    const adminLogin = await request(server)
      .post('/api/auth/login')
      .send({ email: 'admin@krikbuzz.live', password: 'admin123' });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.token;

    const adminSim = await request(server)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', delivery: { runsBatter: 1, runsExtras: 0, extraType: 'none', isWicket: false } });
       expect(adminSim.status).toBe(200);
  });

  it('GET /api/matches and /balls?since=0 return ordered balls', async () => {
    const matchesRes = await request(server).get('/api/matches');
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.matches.some((m: { id: string }) => m.id === 'demo')).toBe(true);

    const ballsRes = await request(server).get('/api/matches/demo/balls?since=0');
    expect(ballsRes.status).toBe(200);
    expect(Array.isArray(ballsRes.body.balls)).toBe(true);
    expect(ballsRes.body.balls.length).toBeGreaterThanOrEqual(1);
  });

  it('predictions enforce valid creation, duplicate 409, and locked over 400', async () => {
    const valid = await request(server)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    expect(valid.status).toBe(201);

    const dup = await request(server)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '11+' });
    expect(dup.status).toBe(409);

    const locked = await request(server)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(locked.status).toBe(400);
  });

  it('GET /api/matches/demo/leaderboard returns 200', async () => {
    const res = await request(server).get('/api/matches/demo/leaderboard');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.leaderboard)).toBe(true);
  });

  it('POST /api/matches/demo/chat enforces 422 moderation and 429 rate limit', async () => {
    const abusive = await request(server)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'kill yourself now' });
    expect(abusive.status).toBe(422);
    expect(abusive.body.error).toBe('Message blocked by moderation');

    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await request(server)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Great shot #${i}` });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses[5]).toBe(429);
  });

  it('POST /api/matches/demo/ask grounds stats and refuses unsupported facts', async () => {
    const statsRes = await request(server)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the current score and run rate?' });
    expect(statsRes.status).toBe(200);
    expect(typeof statsRes.body.answer).toBe('string');

    const refusalRes = await request(server)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the stadium weather and career test average?' });
    expect(refusalRes.status).toBe(200);
    expect(refusalRes.body.answer.toLowerCase()).toContain('does not contain');
  });
});