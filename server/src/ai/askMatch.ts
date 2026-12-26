import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { balls, matches, playerStats } from '../db/schema.js';
import { buildScoreboardSnapshot } from '../engine/matchEngine.js';
import { generateGroundedText } from './client.js';

const SYSTEM_PROMPT = `You are Krikbuzz Match Analyst. Answer ONLY using the provided verified match JSON. Never guess, extrapolate, or invent statistics. If the user asks something not supported by the match data (e.g., player career history, weather, future predictions, or missing stats), explicitly state that the current match data does not contain that information.`;

export async function answerMatchQuestion(
  matchId: string,
  question: string
): Promise<{ answer: string; grounded: boolean }> {
  const match = await db.query.matches.findFirst({ where: eq(matches.id, matchId) });
  if (!match) {
    throw new Error('Match not found');
  }

  const scoreboard = await buildScoreboardSnapshot(matchId);

  const fallOfWickets = await db.query.playerStats.findMany({
    where: and(
      eq(playerStats.matchId, matchId),
      eq(playerStats.innings, match.currentInnings),
      eq(playerStats.isOut, true)
    ),
    orderBy: [asc(playerStats.battingOrder)],
  });

  const recentBalls = await db.query.balls.findMany({
    where: eq(balls.matchId, matchId),
    orderBy: [desc(balls.seq)],
    limit: 12,
  });

  const verifiedContext = {
    match: {
      id: match.id,
      title: match.title,
      status: match.status,
      oversLimit: match.oversLimit,
      currentInnings: match.currentInnings,
      resultText: match.resultText,
    },
    scoreboard,
    fallOfWickets: fallOfWickets.map((p) => ({
      player: p.playerName,
      runs: p.runsScored,
      balls: p.ballsFaced,
      dismissal: p.dismissalText,
    })),
    recentBalls: recentBalls.reverse().map((b) => ({
      seq: b.seq,
      innings: b.innings,
      over: b.overDisplay,
      batter: b.batterName,
      bowler: b.bowlerName,
      runsBatter: b.runsBatter,
      runsExtras: b.runsExtras,
      extraType: b.extraType,
      isWicket: b.isWicket,
      commentary: b.commentary,
    })),
  };

  const lowerQ = question.toLowerCase();
  const asksUnsupported =
    /weather|rain|temperature|pitch report|career|century|ipl|odi|test|future|who will win|predict/i.test(
      lowerQ
    );

  const fallbackAnswer = () => {
    if (asksUnsupported) {
      return 'The current match data does not contain that information (no weather, career history, or future predictions are recorded).';
    }
    if (/run rate|rr/i.test(lowerQ)) {
      return `${scoreboard.battingTeam} are ${scoreboard.runs}/${scoreboard.wickets} in ${scoreboard.overs} overs at a run rate of ${scoreboard.runRate}.`;
    }
    if (/score|wickets|total/i.test(lowerQ)) {
      return `${scoreboard.battingTeam} are ${scoreboard.runs}/${scoreboard.wickets} in ${scoreboard.overs} overs (target: ${scoreboard.targetRuns ?? 'N/A'}).`;
    }
    const topBatter = [...scoreboard.batters].sort((a, b) => b.runs - a.runs)[0];
    return `Current score: ${scoreboard.battingTeam} ${scoreboard.runs}/${scoreboard.wickets} in ${scoreboard.overs} overs (RR ${scoreboard.runRate}). Top batter so far: ${topBatter?.name ?? 'N/A'} (${topBatter?.runs ?? 0} off ${topBatter?.balls ?? 0}).`;
  };

  const { text: answer } = await generateGroundedText(
    {
      systemInstruction: SYSTEM_PROMPT,
      prompt: `VERIFIED_MATCH_JSON:\n${JSON.stringify(verifiedContext)}\n\nQUESTION:\n${question}`,
      maxOutputTokens: 250,
    },
    fallbackAnswer
  );

  return { answer, grounded: true };
}