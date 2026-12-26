import { Server as HttpServer } from 'http';
import { URL } from 'url';
import { and, asc, eq, gt } from 'drizzle-orm';
import { WebSocket, WebSocketServer } from 'ws';
import { db } from '../db/index.js';
import { balls } from '../db/schema.js';
import { buildScoreboardSnapshot } from '../engine/matchEngine.js';
import { matchChannel, redisSub } from '../redis/index.js';

interface ClientState {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  buffer: Array<{ seq?: number; raw: string }>;
  lastSentSeq: number;
}

export class WebSocketHub {
  private wss: WebSocketServer;
  private clientsByMatch = new Map<string, Set<ClientState>>();
  private subscribedChannels = new Set<string>();

  constructor(server: HttpServer) {
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (request, socket, head) => {
      try {
        const parsedUrl = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
        if (parsedUrl.pathname !== '/ws') {
          socket.destroy();
          return;
        }

        const matchId = parsedUrl.searchParams.get('matchId') || 'demo';
        const sinceParam = parsedUrl.searchParams.get('since');
        const since = sinceParam ? Math.max(0, parseInt(sinceParam, 10) || 0) : 0;

        this.wss.handleUpgrade(request, socket, head, (ws) => {
          void this.handleConnection(ws, matchId, since);
        });
      } catch {
        socket.destroy();
      }
    });

    redisSub.on('message', (channel, message) => {
      this.handleRedisPubSubMessage(channel, message);
    });
  }

  private async ensureSubscribed(matchId: string): Promise<void> {
    const channel = matchChannel(matchId);
    if (!this.subscribedChannels.has(channel)) {
      this.subscribedChannels.add(channel);
      await redisSub.subscribe(channel);
    }
  }

  private handleRedisPubSubMessage(channel: string, rawMessage: string): void {
    const matchId = channel.replace('krikbuzz:match:', '');
    const subscribers = this.clientsByMatch.get(matchId);
    if (!subscribers || subscribers.size === 0) return;

    let parsedSeq: number | undefined;
    try {
      const parsed = JSON.parse(rawMessage);
      if (parsed.type === 'ball' && typeof parsed.seq === 'number') {
        parsedSeq = parsed.seq;
      } else if (parsed.type === 'match_reset') {
        // Reset sequence tracking on match reset
        for (const client of subscribers) {
          client.lastSentSeq = 0;
        }
      }
    } catch {
      // Ignore malformed JSON
    }

    for (const client of subscribers) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.replaying) {
        // Buffer live pub/sub frames while DB replay is still flushing
        client.buffer.push({ seq: parsedSeq, raw: rawMessage });
      } else {
        if (parsedSeq !== undefined && parsedSeq <= client.lastSentSeq) {
          continue; // Deduplicate
        }
        if (parsedSeq !== undefined) {
          client.lastSentSeq = parsedSeq;
        }
        client.ws.send(rawMessage);
      }
    }
  }

  private async handleConnection(
    ws: WebSocket,
    matchId: string,
    since: number
  ): Promise<void> {
    const state: ClientState = {
      ws,
      matchId,
      replaying: true,
      buffer: [],
      lastSentSeq: since,
    };

    if (!this.clientsByMatch.has(matchId)) {
      this.clientsByMatch.set(matchId, new Set());
    }
    this.clientsByMatch.get(matchId)!.add(state);

    ws.on('close', () => {
      const set = this.clientsByMatch.get(matchId);
      if (set) {
        set.delete(state);
        if (set.size === 0) {
          this.clientsByMatch.delete(matchId);
        }
      }
    });

    ws.on('error', () => {
      ws.close();
    });

    try {
      // 1. Subscribe to live Redis Pub/Sub FIRST so concurrent balls enter state.buffer
      await this.ensureSubscribed(matchId);

      // 2. Fetch persisted balls with seq > since ordered ASC
      const missedBalls = await db.query.balls.findMany({
        where: and(eq(balls.matchId, matchId), gt(balls.seq, since)),
        orderBy: [asc(balls.seq)],
      });

      const currentScoreboard = await buildScoreboardSnapshot(matchId);

      // 3. Flush historical balls strictly in ASC order before any live events
      for (const ballRow of missedBalls) {
        if (ws.readyState !== WebSocket.OPEN) return;
        const payload = JSON.stringify({
          type: 'ball',
          seq: ballRow.seq,
          matchId,
          ball: ballRow,
          scoreboard: ballRow.scoreboardSnapshot ?? currentScoreboard,
        });
        ws.send(payload);
        state.lastSentSeq = Math.max(state.lastSentSeq, ballRow.seq);
      }

      // 4. Drain buffered live events arriving during DB query, deduplicating by seq
      while (state.buffer.length > 0) {
        if (ws.readyState !== WebSocket.OPEN) return;
        const item = state.buffer.shift()!;
        if (item.seq !== undefined) {
          if (item.seq <= state.lastSentSeq) {
            continue;
          }
          state.lastSentSeq = item.seq;
        }
        ws.send(item.raw);
      }

      // 5. Switch to direct live forwarding
      state.replaying = false;
    } catch (err) {
      console.error('[WS Hub] Replay handshake failed:', err);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, 'Replay synchronization failed');
      }
    }
  }

  public close(): void {
    this.wss.close();
  }
}