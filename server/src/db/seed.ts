import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from './index.js';
import { users, matches, playerStats, balls, predictions, chatMessages } from './schema.js';

export const TEAM_INDIA = [
  'Rohit Sharma',
  'Virat Kohli',
  'Suryakumar Yadav',
  'Rishabh Pant',
  'Hardik Pandya',
  'Ravindra Jadeja',
  'Jasprit Bumrah',
];

export const TEAM_AUSTRALIA = [
  'Travis Head',
  'David Warner',
  'Mitchell Marsh',
  'Glenn Maxwell',
  'Marcus Stoinis',
  'Pat Cummins',
  'Mitchell Starc',
];

export async function initializeInningsPlayers(
  matchId: string,
  innings: number,
  battingTeam: string,
  bowlingTeam: string
): Promise<void> {
  const batters = battingTeam === 'India' ? TEAM_INDIA : TEAM_AUSTRALIA;
  const bowlers = bowlingTeam === 'Australia' ? TEAM_AUSTRALIA : TEAM_INDIA;

  const rows = [
    ...batters.map((name, idx) => ({
      matchId,
      innings,
      playerName: name,
      team: battingTeam,
      battingOrder: idx + 1,
      isStriker: idx === 0,
      isNonStriker: idx === 1,
      isOut: false,
      runsScored: 0,
      ballsFaced: 0,
      fours: 0,
      sixes: 0,
      isCurrentBowler: false,
      bowlingLegalBalls: 0,
      runsConceded: 0,
      wicketsTaken: 0,
    })),
    ...bowlers.map((name, idx) => ({
      matchId,
      innings,
      playerName: name,
      team: bowlingTeam,
      battingOrder: 99,
      isStriker: false,
      isNonStriker: false,
      isOut: false,
      runsScored: 0,
      ballsFaced: 0,
      fours: 0,
      sixes: 0,
      isCurrentBowler: idx === bowlers.length - 1, // Opening bowler (Starc / Bumrah)
      bowlingLegalBalls: 0,
      runsConceded: 0,
      wicketsTaken: 0,
    })),
  ];

  await db.insert(playerStats).values(rows).onConflictDoNothing();
}

export async function resetDemoMatch(matchId = 'demo'): Promise<void> {
  await db.delete(balls).where(eq(balls.matchId, matchId));
  await db.delete(playerStats).where(eq(playerStats.matchId, matchId));
  await db.delete(predictions).where(eq(predictions.matchId, matchId));
  await db.delete(chatMessages).where(eq(chatMessages.matchId, matchId));

  await db
    .insert(matches)
    .values({
      id: matchId,
      title: 'India vs Australia — T20 Blitz Showcase',
      teamA: 'India',
      teamB: 'Australia',
      oversLimit: 5,
      status: 'live',
      currentInnings: 1,
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extrasWide: 0,
      extrasNoBall: 0,
      extrasBye: 0,
      extrasLegBye: 0,
      targetRuns: null,
      resultText: null,
      lastSeq: 0,
    })
    .onConflictDoUpdate({
      target: matches.id,
      set: {
        status: 'live',
        currentInnings: 1,
        battingTeam: 'India',
        bowlingTeam: 'Australia',
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extrasWide: 0,
        extrasNoBall: 0,
        extrasBye: 0,
        extrasLegBye: 0,
        targetRuns: null,
        resultText: null,
        lastSeq: 0,
        updatedAt: new Date(),
      },
    });

  await initializeInningsPlayers(matchId, 1, 'India', 'Australia');
}

export async function seedDatabase(): Promise<void> {
  // 1. Ensure Admin Account
  const adminEmail = 'admin@krikbuzz.live';
  const existingAdmin = await db.query.users.findFirst({
    where: eq(users.email, adminEmail),
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash('admin123', 10);
    await db.insert(users).values({
      email: adminEmail,
      passwordHash,
      name: 'Krikbuzz Admin',
      role: 'admin',
    });
  }

  // 2. Ensure Live Match id="demo" exists
  const demoMatch = await db.query.matches.findFirst({
    where: eq(matches.id, 'demo'),
  });

  if (!demoMatch) {
    await resetDemoMatch('demo');
  } else if (demoMatch.status === 'completed') {
    await resetDemoMatch('demo');
  }
}