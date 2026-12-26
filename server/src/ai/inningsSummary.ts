import { publishMatchEvent } from '../redis/index.js';
import { buildScoreboardSnapshot } from '../engine/matchEngine.js';
import { generateGroundedText } from './client.js';

export async function generateAndBroadcastInningsSummary(
  matchId: string,
  completedInnings: number
): Promise<string[]> {
  const snap = await buildScoreboardSnapshot(matchId);

  const fallbackBullets = () => {
    const topBatter = [...snap.batters].sort((a, b) => b.runs - a.runs)[0];
    const bestBowler = [...snap.bowlers].sort((a, b) => b.wickets - a.wickets)[0];
    return [
      `${snap.battingTeam} finished Innings ${completedInnings} on ${snap.runs}/${snap.wickets} in ${snap.overs} overs (RR ${snap.runRate}).`,
      topBatter
        ? `Batting lead: ${topBatter.name} scored ${topBatter.runs} (${topBatter.balls} balls, SR ${topBatter.strikeRate}).`
        : 'Balanced batting contribution across the order.',
      bestBowler
        ? `Bowling pick: ${bestBowler.name} took ${bestBowler.wickets} wicket(s) for ${bestBowler.runs} runs (Econ ${bestBowler.economy}).`
        : `Extras conceded: ${snap.extras.total}.`,
    ];
  };

  const { text } = await generateGroundedText(
    {
      systemInstruction:
        'Summarize the completed cricket innings in exactly 3 concise bullet points using only the provided scorecard JSON. No markdown fences.',
      prompt: JSON.stringify({ completedInnings, scoreboard: snap }),
      maxOutputTokens: 180,
    },
    () => fallbackBullets().join('\n')
  );

  const bullets = text
    .split('\n')
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean)
    .slice(0, 3);

  const finalBullets = bullets.length > 0 ? bullets : fallbackBullets();

  await publishMatchEvent(matchId, {
    type: 'innings_summary',
    matchId,
    innings: completedInnings,
    bullets: finalBullets,
    scoreboard: snap,
  });

  return finalBullets;
}