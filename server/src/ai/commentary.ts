import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { balls } from '../db/schema.js';
import { publishMatchEvent } from '../redis/index.js';
import { generateGroundedText } from './client.js';

export interface BallTelemetry {
  seq: number;
  innings: number;
  overDisplay: string;
  batterName: string;
  bowlerName: string;
  runsBatter: number;
  runsExtras: number;
  extraType: string;
  isWicket: boolean;
  wicketType: string | null;
  score: string;
  runRate: string;
}

function deterministicCommentary(t: BallTelemetry): string {
  if (t.isWicket) {
    return `Timber/caught! ${t.bowlerName} removes ${t.batterName} (${t.wicketType ?? 'out'}) — ${t.score} (${t.overDisplay}).`;
  }
  if (t.runsBatter === 6) {
    return `Into the orbit! ${t.batterName} smokes ${t.bowlerName} for six to push ${t.score}.`;
  }
  if (t.runsBatter === 4) {
    return `Pierced the gap! ${t.batterName} threads ${t.bowlerName} for four (${t.score}).`;
  }
  if (t.extraType === 'wide' || t.extraType === 'noBall') {
    return `Off target from ${t.bowlerName} — ${t.extraType} adds ${t.runsExtras} (${t.score}).`;
  }
  if (t.runsBatter === 0 && t.runsExtras === 0) {
    return `Dot ball squeeze by ${t.bowlerName}; ${t.batterName} stays on ${t.score}.`;
  }
  return `Quickly turned for ${t.runsBatter + t.runsExtras} by ${t.batterName} off ${t.bowlerName} (${t.score}).`;
}

export async function generateAndBroadcastBallCommentary(
  matchId: string,
  telemetry: BallTelemetry
): Promise<void> {
  const { text: commentary } = await generateGroundedText(
    {
      systemInstruction:
        'You are a crisp cricket broadcaster. Return exactly ONE punchy sentence using only the provided telemetry JSON. Never invent stats.',
      prompt: JSON.stringify(telemetry),
      maxOutputTokens: 80,
    },
    () => deterministicCommentary(telemetry)
  );

  await db
    .update(balls)
    .set({ commentary })
    .where(and(eq(balls.matchId, matchId), eq(balls.seq, telemetry.seq)));

  await publishMatchEvent(matchId, {
    type: 'commentary_update',
    matchId,
    seq: telemetry.seq,
    commentary,
  });
}