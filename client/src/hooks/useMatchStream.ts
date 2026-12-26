'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { triggerWicketNotification } from '@/lib/sound';
import {
    BallEvent,
    ChatMessage,
    InningsSummary,
    LeaderboardEntry,
    ScoreboardSnapshot,
} from '@/lib/types';
import { mergeScoreboard } from '@/lib/scoreboard';


export type ConnectionState = 'live' | 'reconnecting' | 'offline';

interface CachedSnapshot {
    scoreboard: ScoreboardSnapshot | null;
    balls: BallEvent[];
    leaderboard: LeaderboardEntry[];
    lastSeq: number;
}

export function useMatchStream(matchId: string, userId: number | null, wicketAlertsEnabled: boolean) {
    const [connectionState, setConnectionState] = useState<ConnectionState>('reconnecting');
    const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
    const [scoreboard, setScoreboard] = useState<ScoreboardSnapshot | null>(null);
    const [balls, setBalls] = useState<BallEvent[]>([]);
    const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
    const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
    const [inningsSummaries, setInningsSummaries] = useState<InningsSummary[]>([]);
    const [wicketBanner, setWicketBanner] = useState<string | null>(null);
    const [settlementToast, setSettlementToast] = useState<string | null>(null);

    const lastSeqRef = useRef<number>(0);
    const seenSeqsRef = useRef<Set<number>>(new Set());
    const prevPointsRef = useRef<number | null>(null);
    const alertsEnabledRef = useRef<boolean>(wicketAlertsEnabled);
    alertsEnabledRef.current = wicketAlertsEnabled;
    const leaderboardRef = useRef<LeaderboardEntry[]>([]);
    leaderboardRef.current = leaderboard;
    const userIdRef = useRef<number | null>(userId);
    userIdRef.current = userId;

    const cacheKey = `kb_cache_${matchId}`;
    const seqKey = `kb_last_seq_${matchId}`;

    const persistCache = useCallback(
        (nextSb: ScoreboardSnapshot | null, nextBalls: BallEvent[], nextLb: LeaderboardEntry[]) => {
            try {
                const payload: CachedSnapshot = {
                    scoreboard: nextSb,
                    balls: nextBalls.slice(-120),
                    leaderboard: nextLb,
                    lastSeq: lastSeqRef.current,
                };
                localStorage.setItem(cacheKey, JSON.stringify(payload));
                localStorage.setItem(seqKey, String(lastSeqRef.current));
            } catch {
                // Storage quota guard
            }
        },
        [cacheKey, seqKey]
    );

    // 1. Load offline snapshot from localStorage immediately on mount
    useEffect(() => {
        try {
            const raw = localStorage.getItem(cacheKey);
            if (raw) {
                const cached = JSON.parse(raw) as CachedSnapshot;
                if (cached.scoreboard) setScoreboard((prev) => mergeScoreboard(prev, cached.scoreboard));
                if (Array.isArray(cached.balls)) {
                    setBalls(cached.balls);
                    seenSeqsRef.current = new Set(cached.balls.map((b) => b.seq));
                }
                if (Array.isArray(cached.leaderboard)) setLeaderboard(cached.leaderboard);
                lastSeqRef.current = Number(localStorage.getItem(seqKey) || cached.lastSeq || 0);
                setIsInitialLoading(false);
            }
        } catch {
            // Ignore corrupt cache
        }
    }, [cacheKey, seqKey]);

    const hydrateFromRest = useCallback(async () => {
        try {
            const [matchRes, ballsRes, lbRes] = await Promise.all([
                api.getMatchState(matchId),
                api.getBallsSince(matchId, 0),
                api.getLeaderboard(matchId),
            ]);

            const sorted = [...ballsRes.balls].sort((a, b) => a.seq - b.seq);
            seenSeqsRef.current = new Set(sorted.map((b) => b.seq));
            lastSeqRef.current = sorted.length > 0 ? sorted[sorted.length - 1].seq : 0;

            setScoreboard((prev) => mergeScoreboard(prev, matchRes.scoreboard));
            setBalls(sorted);
            setLeaderboard(lbRes.leaderboard);
            persistCache(matchRes.scoreboard, sorted, lbRes.leaderboard);
        } finally {
            setIsInitialLoading(false);
        }
    }, [matchId, persistCache]);

    // 2. WebSocket stream with ?since=<lastSeq> + exponential backoff + online/offline listeners
    useEffect(() => {
        let ws: WebSocket | null = null;
        let reconnectTimer: number | null = null;
        let attempt = 0;
        let disposed = false;

        const connect = () => {
            if (disposed) return;
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                setConnectionState('offline');
                return;
            }

            setConnectionState('reconnecting');
            const wsBase =
                process.env.NEXT_PUBLIC_WS_URL ||
                `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.hostname}:4000`;
            const url = `${wsBase}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;

            ws = new WebSocket(url);

            ws.onopen = () => {
                if (disposed) return;
                attempt = 0;
                setConnectionState('live');
            };

            ws.onmessage = (ev) => {
                if (disposed) return;
                const msg = JSON.parse(ev.data as string);

                if (msg.type === 'ball' && msg.ball) {
                    const ball: BallEvent = msg.ball;
                    const isNew = !seenSeqsRef.current.has(ball.seq);
                    let nextBalls: BallEvent[] | null = null;

                    if (isNew) {
                        seenSeqsRef.current.add(ball.seq);
                        lastSeqRef.current = Math.max(lastSeqRef.current, ball.seq);
                        localStorage.setItem(seqKey, String(lastSeqRef.current));

                        setBalls((prev) => {
                            nextBalls = [...prev, ball].sort((a, b) => a.seq - b.seq);
                            return nextBalls;
                        });

                        if (ball.isWicket && alertsEnabledRef.current) {
                            const headline = `WICKET! ${ball.batterName} (${ball.wicketType || 'Out'})`;
                            const detail = `${ball.bowlerName} strikes at ${ball.overDisplay} • ${msg.scoreboard?.runs ?? ''}/${msg.scoreboard?.wickets ?? ''}`;
                            setWicketBanner(`${headline} — ${detail}`);
                            triggerWicketNotification(headline, detail);
                            window.setTimeout(() => setWicketBanner(null), 6000);
                        }
                    }

                    if (msg.scoreboard) {
                        setScoreboard((prev) => {
                            const merged = mergeScoreboard(prev, msg.scoreboard);
                            if (isNew && nextBalls) {
                                persistCache(merged, nextBalls, leaderboardRef.current);
                            }
                            return merged;
                        });
                    }
                } else if (msg.type === 'commentary_update') {
                    setBalls((prev) =>
                        prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b))
                    );
                } else if (msg.type === 'leaderboard_update' && Array.isArray(msg.leaderboard)) {
                    const nextLb: LeaderboardEntry[] = msg.leaderboard;
                    setLeaderboard(nextLb);

                    if (userIdRef.current !== null) {
                        const me = nextLb.find((r) => r.userId === userIdRef.current);
                        if (me) {
                            const delta = prevPointsRef.current !== null ? me.points - prevPointsRef.current : 0;
                            prevPointsRef.current = me.points;
                            if (delta > 0 && msg.settledOver) {
                                setSettlementToast(
                                    `Over ${msg.settledOver.over} settled (${msg.settledOver.totalRuns} runs) — You earned +${delta} pts!`
                                );
                                window.setTimeout(() => setSettlementToast(null), 5000);
                            }
                        }
                    }
                } else if (msg.type === 'chat' && msg.message) {
                    setChatMessages((prev) => {
                        if (prev.some((m) => m.id === msg.message.id)) return prev;
                        return [...prev.slice(-99), msg.message];
                    });
                } else if (msg.type === 'innings_summary') {
                    setInningsSummaries((prev) => {
                        const rest = prev.filter((s) => s.innings !== msg.innings);
                        return [...rest, { innings: msg.innings, bullets: msg.bullets ?? [] }];
                    });
                }
            };

            ws.onclose = () => {
                if (disposed) return;
                if (typeof navigator !== 'undefined' && !navigator.onLine) {
                    setConnectionState('offline');
                    return;
                }
                setConnectionState('reconnecting');
                const delay = Math.min(15000, 1000 * Math.pow(2, attempt));
                attempt += 1;
                reconnectTimer = window.setTimeout(connect, delay);
            };
        };

        const handleOnline = () => {
            attempt = 0;
            connect();
        };
        const handleOffline = () => {
            setConnectionState('offline');
            ws?.close();
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        hydrateFromRest()
            .catch(() => setConnectionState(navigator.onLine ? 'reconnecting' : 'offline'))
            .finally(() => {
                if (!disposed) connect();
            });

        return () => {
            disposed = true;
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            if (reconnectTimer) clearTimeout(reconnectTimer);
            ws?.close();
        };
    }, [matchId, hydrateFromRest, persistCache, seqKey]);

    return {
        connectionState,
        isInitialLoading,
        scoreboard,
        balls,
        leaderboard,
        chatMessages,
        inningsSummaries,
        wicketBanner,
        settlementToast,
        lastSeq: lastSeqRef.current,
        dismissWicketBanner: () => setWicketBanner(null),
        dismissSettlementToast: () => setSettlementToast(null),
    };
}