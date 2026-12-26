import {
    AuthUser,
    BallEvent,
    ChatMessage,
    LeaderboardEntry,
    PredictionBucket,
    PredictionRecord,
    ScoreboardSnapshot,
  } from './types';
  
  export class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  }
  
  async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(res.status, (data as { error?: string }).error || `HTTP ${res.status}`);
    }
    return data as T;
  }
  
  export const api = {
    login: (email: string, password: string) =>
      requestJson<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
  
    signup: (name: string, email: string, password: string) =>
      requestJson<{ token: string; user: AuthUser }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      }),
  
    getMatchState: (matchId: string) =>
      requestJson<{ scoreboard: ScoreboardSnapshot }>(`/api/matches/${matchId}`),
  
    getBallsSince: (matchId: string, since: number) =>
      requestJson<{ balls: BallEvent[] }>(`/api/matches/${matchId}/balls?since=${since}`),
  
    getLeaderboard: (matchId: string) =>
      requestJson<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`),
  
    submitPrediction: (
      matchId: string,
      token: string,
      payload: { innings: number; over: number; bucket: PredictionBucket }
    ) =>
      requestJson<{ prediction: PredictionRecord }>(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      }),
  
    sendChat: (matchId: string, token: string, text: string) =>
      requestJson<{ message: ChatMessage }>(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text }),
      }),
  
    askMatch: (matchId: string, question: string) =>
      requestJson<{ answer: string }>(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question }),
      }),
  };