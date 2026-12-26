import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { generateAndBroadcastBallCommentary } from '../ai/commentary.js';
import { generateAndBroadcastInningsSummary } from '../ai/inningsSummary.js';
import {
  balls,
  matches,
  playerStats,
  predictions,
  users,
} from '../db/schema.js';
import { initializeInningsPlayers } from '../db/seed.js';
import { publishMatchEvent } from '../redis/index.js';
import {
  calculateEconomy,
  calculateRunRate,
  calculateStrikeRate,
  formatOvers,
  PredictionBucket,
  scorePredictionBucket,
} from './cricketMath.js';

export interface DeliveryInput {
  runsBatter: number;
  runsExtras: number;
  extraType: 'none' | 'wide' | 'noBall' | 'bye' | 'legBye';
  isWicket: boolean;
  wicketType?: string;
  commentary?: string;
}

export async function getLeaderboard(matchId: string) {
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      points: sql<number>`COALESCE(SUM(${predictions.pointsAwarded}), 0)::int`,
      predictionsCount: sql<number>`COUNT(${predictions.id})::int`,
      exactHits: sql<number>`COUNT(CASE WHEN ${predictions.pointsAwarded} = 10 THEN 1 END)::int`,
    })
    .from(predictions)
    .innerJoin(users, eq(predictions.userId, users.id))
    .where(eq(predictions.matchId, matchId))
    .groupBy(users.id, users.name, users.email)
    .orderBy(
      desc(sql`COALESCE(SUM(${predictions.pointsAwarded}), 0)`),
      desc(sql`COUNT(CASE WHEN ${predictions.pointsAwarded} = 10 THEN 1 END)`),
      asc(users.id)
    );

  return rows.map((row, idx) => ({
    rank: idx + 1,
    ...row,
  }));
}

export async function buildScoreboardSnapshot(matchId: string) {
  const match = await db.query.matches.findFirst({
    where: eq(matches.id, matchId),
  });
  if (!match) throw new Error(`Match ${matchId} not found`);

  const stats = await db.query.playerStats.findMany({
    where: and(
      eq(playerStats.matchId, matchId),
      eq(playerStats.innings, match.currentInnings)
    ),
    orderBy: [asc(playerStats.battingOrder), asc(playerStats.id)],
  });

  const batters = stats
    .filter((p) => p.team === match.battingTeam)
    .map((b) => ({
      id: b.id,
      name: b.playerName,
      runs: b.runsScored,
      balls: b.ballsFaced,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: calculateStrikeRate(b.runsScored, b.ballsFaced),
      isStriker: b.isStriker,
      isNonStriker: b.isNonStriker,
      isOut: b.isOut,
      dismissalText: b.dismissalText,
    }));

  const bowlers = stats
    .filter((p) => p.team === match.bowlingTeam && (p.bowlingLegalBalls > 0 || p.isCurrentBowler))
    .map((bw) => ({
      id: bw.id,
      name: bw.playerName,
      overs: formatOvers(bw.bowlingLegalBalls),
      legalBalls: bw.bowlingLegalBalls,
      runs: bw.runsConceded,
      wickets: bw.wicketsTaken,
      economy: calculateEconomy(bw.runsConceded, bw.bowlingLegalBalls),
      isCurrentBowler: bw.isCurrentBowler,
    }));

  return {
    matchId: match.id,
    title: match.title,
    status: match.status,
    currentInnings: match.currentInnings,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    runs: match.runs,
    wickets: match.wickets,
    legalBalls: match.legalBalls,
    overs: formatOvers(match.legalBalls),
    runRate: calculateRunRate(match.runs, match.legalBalls),
    extras: {
      total:
        match.extrasWide +
        match.extrasNoBall +
        match.extrasBye +
        match.extrasLegBye,
      wide: match.extrasWide,
      noBall: match.extrasNoBall,
      bye: match.extrasBye,
      legBye: match.extrasLegBye,
    },
    targetRuns: match.targetRuns,
    resultText: match.resultText,
    batters,
    bowlers,
  };
}

/**
 * Processes a single delivery atomically inside a PostgreSQL transaction,
 * updates match & player scorecards, settles over predictions on the 6th legal ball,
 * and publishes both `ball` and `leaderboard_update` events to Redis Pub/Sub.
 */
export async function processDelivery(matchId: string, input: DeliveryInput) {
  let leaderboardUpdated = false;
  let settledOverInfo: { innings: number; over: number; totalRuns: number } | null = null;

  const result = await db.transaction(async (tx) => {
    // Lock match row FOR UPDATE to guarantee monotonic seq ordering under concurrency
    const lockedRows = await tx.execute(
      sql`SELECT * FROM matches WHERE id = ${matchId} FOR UPDATE`
    );
    const rawMatch = lockedRows.rows[0] as Record<string, any> | undefined;
    if (!rawMatch) {
      throw new Error(`Match ${matchId} not found`);
    }

    if (rawMatch.status === 'completed') {
      return null;
    }

    const currentInnings: number = rawMatch.current_innings;
    const battingTeam: string = rawMatch.batting_team;
    const bowlingTeam: string = rawMatch.bowling_team;
    const oversLimit: number = rawMatch.overs_limit;
    const maxLegalBalls = oversLimit * 6;
    const prevLegalBalls: number = rawMatch.legal_balls;
    const prevRuns: number = rawMatch.runs;
    const prevWickets: number = rawMatch.wickets;
    const nextSeq: number = rawMatch.last_seq + 1;

    const currentStats = await tx.query.playerStats.findMany({
      where: and(
        eq(playerStats.matchId, matchId),
        eq(playerStats.innings, currentInnings)
      ),
      orderBy: [asc(playerStats.battingOrder), asc(playerStats.id)],
    });

    const striker = currentStats.find((p) => p.team === battingTeam && p.isStriker);
    const nonStriker = currentStats.find((p) => p.team === battingTeam && p.isNonStriker);
    const bowler = currentStats.find((p) => p.team === bowlingTeam && p.isCurrentBowler);

    if (!striker || !bowler) {
      throw new Error(`Active striker or bowler missing for match ${matchId}`);
    }

    const isLegal = input.extraType !== 'wide' && input.extraType !== 'noBall';
    const totalBallRuns = input.runsBatter + input.runsExtras;

    const newLegalBalls = prevLegalBalls + (isLegal ? 1 : 0);
    const newRuns = prevRuns + totalBallRuns;
    const newWickets = prevWickets + (input.isWicket ? 1 : 0);

    // Over indexing: 0-indexed overNumber for delivery placement
    const overNumber = Math.floor(prevLegalBalls / 6);
    const ballInOver = isLegal
      ? (prevLegalBalls % 6) + 1
      : (prevLegalBalls % 6) + 1;
    const overDisplay = formatOvers(newLegalBalls);

    // Update Batter Stats
    const batterBallsIncrement = input.extraType === 'wide' ? 0 : 1;
    const newBatterRuns = striker.runsScored + input.runsBatter;
    const newBatterBalls = striker.ballsFaced + batterBallsIncrement;
    const newFours = striker.fours + (input.runsBatter === 4 ? 1 : 0);
    const newSixes = striker.sixes + (input.runsBatter === 6 ? 1 : 0);

    // Update Bowler Stats (byes & legByes don't count against bowler runs conceded)
    const bowlerRunsConcededIncrement =
      input.extraType === 'bye' || input.extraType === 'legBye'
        ? 0
        : totalBallRuns;
    const bowlerWicketIncrement =
      input.isWicket && input.wicketType !== 'Run Out' ? 1 : 0;

    await tx
      .update(playerStats)
      .set({
        runsScored: newBatterRuns,
        ballsFaced: newBatterBalls,
        fours: newFours,
        sixes: newSixes,
        isOut: input.isWicket ? true : striker.isOut,
        dismissalText: input.isWicket
          ? `${input.wicketType || 'Caught'} b ${bowler.playerName}`
          : striker.dismissalText,
      })
      .where(eq(playerStats.id, striker.id));

    await tx
      .update(playerStats)
      .set({
        bowlingLegalBalls: bowler.bowlingLegalBalls + (isLegal ? 1 : 0),
        runsConceded: bowler.runsConceded + bowlerRunsConcededIncrement,
        wicketsTaken: bowler.wicketsTaken + bowlerWicketIncrement,
      })
      .where(eq(playerStats.id, bowler.id));

    // Handle Wicket: bring in next available batter
    let activeStrikerId = striker.id;
    let activeNonStrikerId = nonStriker?.id ?? null;

    if (input.isWicket) {
      await tx
        .update(playerStats)
        .set({ isStriker: false, isNonStriker: false })
        .where(eq(playerStats.id, striker.id));

      const nextBatter = currentStats.find(
        (p) =>
          p.team === battingTeam &&
          !p.isOut &&
          p.id !== striker.id &&
          p.id !== nonStriker?.id
      );

      if (nextBatter) {
        await tx
          .update(playerStats)
          .set({ isStriker: true, isNonStriker: false })
          .where(eq(playerStats.id, nextBatter.id));
        activeStrikerId = nextBatter.id;
      } else {
        activeStrikerId = -1;
      }
    }

    // Strike rotation on odd runs (runsBatter + running extras)
    const physicalRunsRun =
      input.extraType === 'wide' || input.extraType === 'noBall'
        ? Math.max(0, input.runsExtras - 1) + input.runsBatter
        : totalBallRuns;

    if (!input.isWicket && physicalRunsRun % 2 === 1 && activeNonStrikerId) {
      await tx
        .update(playerStats)
        .set({ isStriker: false, isNonStriker: true })
        .where(eq(playerStats.id, activeStrikerId));
      await tx
        .update(playerStats)
        .set({ isStriker: true, isNonStriker: false })
        .where(eq(playerStats.id, activeNonStrikerId));
      [activeStrikerId, activeNonStrikerId] = [activeNonStrikerId, activeStrikerId];
    }

    // Check End of Over (6th legal ball completed)
    const completedOverJustNow = isLegal && newLegalBalls % 6 === 0;
    if (completedOverJustNow) {
      // Swap strike at end of over
      if (activeStrikerId !== -1 && activeNonStrikerId) {
        await tx
          .update(playerStats)
          .set({ isStriker: false, isNonStriker: true })
          .where(eq(playerStats.id, activeStrikerId));
        await tx
          .update(playerStats)
          .set({ isStriker: true, isNonStriker: false })
          .where(eq(playerStats.id, activeNonStrikerId));
      }

      // Rotate bowler for next over
      const bowlersList = currentStats.filter((p) => p.team === bowlingTeam);
      if (bowlersList.length > 1) {
        const currIdx = bowlersList.findIndex((b) => b.id === bowler.id);
        const nextBowler = bowlersList[(currIdx + 1) % bowlersList.length];
        await tx
          .update(playerStats)
          .set({ isCurrentBowler: false })
          .where(eq(playerStats.id, bowler.id));
        await tx
          .update(playerStats)
          .set({ isCurrentBowler: true })
          .where(eq(playerStats.id, nextBowler.id));
      }

      // Settle Predictions for the completed 1-indexed over
      const completedOverOneIndexed = overNumber + 1;
      const priorOverBalls = await tx.query.balls.findMany({
        where: and(
          eq(balls.matchId, matchId),
          eq(balls.innings, currentInnings),
          eq(balls.overNumber, overNumber)
        ),
      });

      const overTotalRuns =
        priorOverBalls.reduce((acc, b) => acc + b.runsBatter + b.runsExtras, 0) +
        totalBallRuns;

      const overPredictions = await tx.query.predictions.findMany({
        where: and(
          eq(predictions.matchId, matchId),
          eq(predictions.innings, currentInnings),
          eq(predictions.over, completedOverOneIndexed),
          eq(predictions.status, 'pending')
        ),
      });

      for (const pred of overPredictions) {
        const pts = scorePredictionBucket(
          pred.bucket as PredictionBucket,
          overTotalRuns
        );
        await tx
          .update(predictions)
          .set({
            status: 'settled',
            actualRuns: overTotalRuns,
            pointsAwarded: pts,
          })
          .where(eq(predictions.id, pred.id));
      }

      leaderboardUpdated = true;
      settledOverInfo = {
        innings: currentInnings,
        over: completedOverOneIndexed,
        totalRuns: overTotalRuns,
      };
    }

    // Extras counters
    const newExtrasWide =
      rawMatch.extras_wide + (input.extraType === 'wide' ? input.runsExtras : 0);
    const newExtrasNoBall =
      rawMatch.extras_no_ball + (input.extraType === 'noBall' ? input.runsExtras : 0);
    const newExtrasBye =
      rawMatch.extras_bye + (input.extraType === 'bye' ? input.runsExtras : 0);
    const newExtrasLegBye =
      rawMatch.extras_leg_bye + (input.extraType === 'legBye' ? input.runsExtras : 0);

    // Check Innings / Match Transition
    const totalBatters = currentStats.filter((p) => p.team === battingTeam).length;
    const allOut = newWickets >= totalBatters - 1;
    const oversExhausted = newLegalBalls >= maxLegalBalls;
    const targetChased =
      currentInnings === 2 &&
      rawMatch.target_runs !== null &&
      newRuns >= rawMatch.target_runs;

    let nextStatus: 'live' | 'completed' = 'live';
    let nextInnings = currentInnings;
    let nextBattingTeam = battingTeam;
    let nextBowlingTeam = bowlingTeam;
    let nextMatchRuns = newRuns;
    let nextMatchWickets = newWickets;
    let nextMatchLegalBalls = newLegalBalls;
    let nextTargetRuns: number | null = rawMatch.target_runs;
    let resultText: string | null = rawMatch.result_text;
    let nextExtrasWide = newExtrasWide;
    let nextExtrasNoBall = newExtrasNoBall;
    let nextExtrasBye = newExtrasBye;
    let nextExtrasLegBye = newExtrasLegBye;

    const commentary =
      input.commentary ||
      buildAutoCommentary(
        bowler.playerName,
        striker.playerName,
        input,
        overDisplay
      );

    // Snapshot immediately after this ball before potential innings reset
    const ballSnapshot = {
      innings: currentInnings,
      battingTeam,
      bowlingTeam,
      runs: newRuns,
      wickets: newWickets,
      legalBalls: newLegalBalls,
      overs: overDisplay,
      runRate: calculateRunRate(newRuns, newLegalBalls),
      extras: {
        total: newExtrasWide + newExtrasNoBall + newExtrasBye + newExtrasLegBye,
        wide: newExtrasWide,
        noBall: newExtrasNoBall,
        bye: newExtrasBye,
        legBye: newExtrasLegBye,
      },
      targetRuns: nextTargetRuns,
    };

    const [insertedBall] = await tx
      .insert(balls)
      .values({
        matchId,
        seq: nextSeq,
        innings: currentInnings,
        overNumber,
        ballInOver,
        overDisplay,
        batterName: striker.playerName,
        bowlerName: bowler.playerName,
        runsBatter: input.runsBatter,
        runsExtras: input.runsExtras,
        extraType: input.extraType,
        isLegal,
        isWicket: input.isWicket,
        wicketType: input.wicketType ?? null,
        commentary,
        scoreboardSnapshot: ballSnapshot,
      })
      .returning();

    if (currentInnings === 1 && (allOut || oversExhausted)) {
      // Transition to 2nd Innings
      nextInnings = 2;
      nextTargetRuns = newRuns + 1;
      nextBattingTeam = bowlingTeam;
      nextBowlingTeam = battingTeam;
      nextMatchRuns = 0;
      nextMatchWickets = 0;
      nextMatchLegalBalls = 0;
      nextExtrasWide = 0;
      nextExtrasNoBall = 0;
      nextExtrasBye = 0;
      nextExtrasLegBye = 0;
    } else if (currentInnings === 2 && (targetChased || allOut || oversExhausted)) {
      nextStatus = 'completed';
      if (targetChased) {
        const wicketsLeft = totalBatters - 1 - newWickets;
        resultText = `${battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
      } else if (newRuns === (rawMatch.target_runs ?? 0) - 1) {
        resultText = 'Match Tied!';
      } else {
        const margin = (rawMatch.target_runs ?? 0) - 1 - newRuns;
        resultText = `${bowlingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
      }
    }

    await tx
      .update(matches)
      .set({
        status: nextStatus,
        currentInnings: nextInnings,
        battingTeam: nextBattingTeam,
        bowlingTeam: nextBowlingTeam,
        runs: nextMatchRuns,
        wickets: nextMatchWickets,
        legalBalls: nextMatchLegalBalls,
        extrasWide: nextExtrasWide,
        extrasNoBall: nextExtrasNoBall,
        extrasBye: nextExtrasBye,
        extrasLegBye: nextExtrasLegBye,
        targetRuns: nextTargetRuns,
        resultText,
        lastSeq: nextSeq,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, matchId));

    return {
      insertedBall,
      transitionedToInnings2: currentInnings === 1 && nextInnings === 2,
      nextBattingTeam,
      nextBowlingTeam,
      matchCompleted: nextStatus === 'completed',
    };
  });

  if (!result) return null;

  if (result.transitionedToInnings2) {
    await initializeInningsPlayers(
      matchId,
      2,
      result.nextBattingTeam,
      result.nextBowlingTeam
    );
  }

  const latestScoreboard = await buildScoreboardSnapshot(matchId);

  const wsBallPayload = {
    type: 'ball' as const,
    seq: result.insertedBall.seq,
    matchId,
    ball: result.insertedBall,
    scoreboard: latestScoreboard,
  };

  await publishMatchEvent(matchId, wsBallPayload);

  void generateAndBroadcastBallCommentary(matchId, {
    seq: result.insertedBall.seq,
    innings: result.insertedBall.innings,
    overDisplay: result.insertedBall.overDisplay,
    batterName: result.insertedBall.batterName,
    bowlerName: result.insertedBall.bowlerName,
    runsBatter: result.insertedBall.runsBatter,
    runsExtras: result.insertedBall.runsExtras,
    extraType: result.insertedBall.extraType,
    isWicket: result.insertedBall.isWicket,
    wicketType: result.insertedBall.wicketType,
    score: `${latestScoreboard.runs}/${latestScoreboard.wickets}`,
    runRate: latestScoreboard.runRate,
  });

  if (result.transitionedToInnings2) {
    void generateAndBroadcastInningsSummary(matchId, 1);
  } else if (result.matchCompleted) {
    void generateAndBroadcastInningsSummary(matchId, latestScoreboard.currentInnings);
  }

  if (leaderboardUpdated) {
    const leaderboard = await getLeaderboard(matchId);
    await publishMatchEvent(matchId, {
      type: 'leaderboard_update',
      matchId,
      settledOver: settledOverInfo,
      leaderboard,
    });
  }

  return wsBallPayload;
}

function buildAutoCommentary(
  bowler: string,
  batter: string,
  input: DeliveryInput,
  overDisplay: string
): string {
  if (input.isWicket) {
    return `${overDisplay} — OUT! ${bowler} strikes! ${batter} is dismissed (${input.wicketType || 'Caught'}).`;
  }
  if (input.extraType === 'wide') {
    return `${overDisplay} — Wide ball from ${bowler}, ${input.runsExtras} extra(s) added.`;
  }
  if (input.extraType === 'noBall') {
    return `${overDisplay} — No-Ball! Free hit coming up. ${input.runsBatter + input.runsExtras} run(s).`;
  }
  if (input.runsBatter === 6) {
    return `${overDisplay} — MAXIMUM! ${batter} launches ${bowler} deep into the stands for SIX!`;
  }
  if (input.runsBatter === 4) {
    return `${overDisplay} — FOUR! Crisp drive through the covers by ${batter} off ${bowler}.`;
  }
  if (input.runsBatter === 0 && input.runsExtras === 0) {
    return `${overDisplay} — Dot ball. Good tight line from ${bowler} to ${batter}.`;
  }
  return `${overDisplay} — ${batter} works ${bowler} away for ${input.runsBatter + input.runsExtras} run(s).`;
}