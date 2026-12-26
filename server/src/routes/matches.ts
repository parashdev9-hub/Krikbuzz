import { Request, Response, Router } from 'express';
import { and, asc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.js';
import { balls, chatMessages, matches, predictions } from '../db/schema.js';
import {
    buildScoreboardSnapshot,
    getLeaderboard,
    processDelivery,
} from '../engine/matchEngine.js';
import { simulator } from '../engine/simulator.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { checkChatRateLimit, publishMatchEvent } from '../redis/index.js';
import { moderateChatMessage } from '../ai/moderation.js';
import { answerMatchQuestion } from '../ai/askMatch.js';

export const matchesRouter = Router();

function getMatchId(req: Request, res: Response): string | null {
    const rawId = req.params.id;
    const matchId = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!matchId || typeof matchId !== 'string') {
        res.status(400).json({ error: 'Invalid match id' });
        return null;
    }
    return matchId;
}

// 4. GET /api/matches -> Returns matches list (always includes id: "demo")
matchesRouter.get('/', async (_req, res) => {
    const allMatches = await db.query.matches.findMany({
        orderBy: [asc(matches.id)],
    });

    const enriched = await Promise.all(
        allMatches.map(async (m) => ({
            ...m,
            scoreboard: await buildScoreboardSnapshot(m.id),
        }))
    );

    res.status(200).json({ matches: enriched });
});

// 5. GET /api/matches/:id/balls?since=<seq> -> 200 OK { "balls": [...] }
matchesRouter.get('/:id/balls', async (req, res) => {
    const matchId = getMatchId(req, res);
    if (!matchId) return;

    const sinceRaw = req.query.since;
    const since =
        typeof sinceRaw === 'string' && sinceRaw.length > 0
            ? Math.max(0, parseInt(sinceRaw, 10) || 0)
            : 0;

    const match = await db.query.matches.findFirst({
        where: eq(matches.id, matchId),
    });
    if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
    }

    const deliveries = await db.query.balls.findMany({
        where: and(eq(balls.matchId, matchId), gt(balls.seq, since)),
        orderBy: [asc(balls.seq)],
    });

    res.status(200).json({ balls: deliveries });
});

// 7. POST /api/matches/:id/predictions
const predictionSchema = z.object({
    innings: z.number().int().min(1).max(2),
    over: z.number().int().min(1),
    bucket: z.enum(['0-5', '6-10', '11+']),
});

matchesRouter.post('/:id/predictions', requireAuth, async (req, res) => {
    const matchId = getMatchId(req, res);
    if (!matchId) return;

    const parsed = predictionSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid prediction payload', details: parsed.error.flatten() });
        return;
    }

    const match = await db.query.matches.findFirst({
        where: eq(matches.id, matchId),
    });
    if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
    }

    if (match.status === 'completed') {
        res.status(400).json({ error: 'Match has already completed' });
        return;
    }

    const { innings, over, bucket } = parsed.data;

    if (over > match.oversLimit) {
        res.status(400).json({ error: `Over ${over} exceeds match overs limit (${match.oversLimit})` });
        return;
    }

    if (innings < match.currentInnings) {
        res.status(400).json({ error: 'Target innings has already completed' });
        return;
    }

    if (innings === match.currentInnings) {
        const startedOrCompletedOverMax =
            match.legalBalls === 0 ? 0 : Math.ceil(match.legalBalls / 6);

        if (over <= startedOrCompletedOverMax) {
            res.status(400).json({
                error: `Over ${over} has already started or completed`,
            });
            return;
        }
    }

    try {
        const [created] = await db
            .insert(predictions)
            .values({
                matchId,
                userId: req.user!.id,
                innings,
                over,
                bucket,
                status: 'pending',
            })
            .returning();

        res.status(201).json({ prediction: created });
    } catch (err: any) {
        if (err?.code === '23505') {
            res.status(409).json({
                error: 'Prediction already submitted for this match, innings, and over',
            });
            return;
        }
        throw err;
    }
});

// 8. GET /api/matches/:id/leaderboard
matchesRouter.get('/:id/leaderboard', async (req, res) => {
    const matchId = getMatchId(req, res);
    if (!matchId) return;

    const match = await db.query.matches.findFirst({
        where: eq(matches.id, matchId),
    });
    if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
    }

    const leaderboard = await getLeaderboard(matchId);
    res.status(200).json({ leaderboard });
});

// 9. POST /api/matches/:id/chat
const chatSchema = z.object({
    text: z.string().min(1).max(500),
});

matchesRouter.post('/:id/chat', requireAuth, async (req, res) => {
    const matchId = getMatchId(req, res);
    if (!matchId) return;

    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Message text must be between 1 and 500 characters' });
        return;
    }

    const match = await db.query.matches.findFirst({
        where: eq(matches.id, matchId),
    });
    if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
    }

    // 1. Moderate BEFORE consuming a rate-limit slot
    const mod = await moderateChatMessage(req.user!.id, matchId, parsed.data.text);
    if (!mod.allowed) {
        res.status(422).json({ error: mod.reason || 'Message blocked by moderation' });
        return;
    }

    // 2. Enforce 5 messages / 10s rate limit on allowed messages
    const rateLimit = await checkChatRateLimit(req.user!.id, 5, 10_000);
    if (!rateLimit.allowed) {
        res.status(429).json({
            error: 'Rate limit exceeded: max 5 messages per 10 seconds',
            retryAfterMs: rateLimit.retryAfterMs,
        });
        return;
    }

    const [saved] = await db
        .insert(chatMessages)
        .values({
            matchId,
            userId: req.user!.id,
            userName: req.user!.name,
            userRole: req.user!.role,
            text: mod.sanitizedText,
        })
        .returning();

    const wsChatPayload = {
        type: 'chat',
        matchId,
        message: saved,
    };

    await publishMatchEvent(matchId, wsChatPayload);

    res.status(201).json({ message: saved });
});

const askSchema = z.object({
    question: z.string().min(1).max(500),
});

// Top-level route (OUTSIDE /:id/chat)
matchesRouter.post('/:id/ask', async (req, res) => {
    const matchId = getMatchId(req, res);
    if (!matchId) return;

    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Question is required' });
        return;
    }

    try {
        const result = await answerMatchQuestion(matchId, parsed.data.question);
        res.status(200).json({ answer: result.answer });
    } catch {
        res.status(404).json({ error: 'Match not found' });
    }
});

// 10. POST /api/matches/:id/simulate (Admin-only)
const simulateSchema = z
    .object({
        action: z.enum(['start', 'stop', 'step', 'reset']).default('step'),
        intervalMs: z.number().int().min(500).max(10000).optional(),
        delivery: z
            .object({
                runsBatter: z.number().int().min(0).max(6).default(0),
                runsExtras: z.number().int().min(0).max(5).default(0),
                extraType: z
                    .enum(['none', 'wide', 'noBall', 'bye', 'legBye'])
                    .default('none'),
                isWicket: z.boolean().default(false),
                wicketType: z.string().optional(),
                commentary: z.string().optional(),
            })
            .optional(),
    })
    .optional();

matchesRouter.post('/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
    const matchId = getMatchId(req, res);
    if (!matchId) return;

    const parsed = simulateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid simulate command', details: parsed.error.flatten() });
        return;
    }

    const match = await db.query.matches.findFirst({
        where: eq(matches.id, matchId),
    });
    if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
    }

    const cmd = parsed.data ?? { action: 'step' as const };

    if (cmd.action === 'start') {
        simulator.start(matchId, cmd.intervalMs);
        res.status(200).json({ status: 'started', matchId, running: true });
        return;
    }

    if (cmd.action === 'stop') {
        simulator.stop(matchId);
        res.status(200).json({ status: 'stopped', matchId, running: false });
        return;
    }

    if (cmd.action === 'reset') {
        await simulator.reset(matchId);
        res.status(200).json({ status: 'reset', matchId });
        return;
    }

    // Default: 'step' -> emit one delivery immediately (custom or simulated)
    const event = cmd.delivery
        ? await processDelivery(matchId, cmd.delivery)
        : await simulator.tick(matchId);

    res.status(200).json({
        status: 'stepped',
        matchId,
        event,
    });
});