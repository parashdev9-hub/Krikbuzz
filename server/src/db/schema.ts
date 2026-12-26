import {
    pgTable,
    serial,
    text,
    integer,
    boolean,
    timestamp,
    uniqueIndex,
    index,
    jsonb,
  } from 'drizzle-orm/pg-core';
  
  export const users = pgTable('users', {
    id: serial('id').primaryKey(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    name: text('name').notNull(),
    role: text('role', { enum: ['fan', 'admin'] }).notNull().default('fan'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  });
  
  export const matches = pgTable('matches', {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    teamA: text('team_a').notNull(),
    teamB: text('team_b').notNull(),
    oversLimit: integer('overs_limit').notNull().default(5),
    status: text('status', { enum: ['live', 'completed'] }).notNull().default('live'),
    currentInnings: integer('current_innings').notNull().default(1),
    battingTeam: text('batting_team').notNull(),
    bowlingTeam: text('bowling_team').notNull(),
    runs: integer('runs').notNull().default(0),
    wickets: integer('wickets').notNull().default(0),
    legalBalls: integer('legal_balls').notNull().default(0),
    extrasWide: integer('extras_wide').notNull().default(0),
    extrasNoBall: integer('extras_no_ball').notNull().default(0),
    extrasBye: integer('extras_bye').notNull().default(0),
    extrasLegBye: integer('extras_leg_bye').notNull().default(0),
    targetRuns: integer('target_runs'),
    resultText: text('result_text'),
    lastSeq: integer('last_seq').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  });
  
  export const playerStats = pgTable(
    'player_stats',
    {
      id: serial('id').primaryKey(),
      matchId: text('match_id')
        .notNull()
        .references(() => matches.id, { onDelete: 'cascade' }),
      innings: integer('innings').notNull().default(1),
      playerName: text('player_name').notNull(),
      team: text('team').notNull(),
      battingOrder: integer('batting_order').notNull().default(99),
      isStriker: boolean('is_striker').notNull().default(false),
      isNonStriker: boolean('is_non_striker').notNull().default(false),
      isOut: boolean('is_out').notNull().default(false),
      dismissalText: text('dismissal_text'),
      runsScored: integer('runs_scored').notNull().default(0),
      ballsFaced: integer('balls_faced').notNull().default(0),
      fours: integer('fours').notNull().default(0),
      sixes: integer('sixes').notNull().default(0),
      isCurrentBowler: boolean('is_current_bowler').notNull().default(false),
      bowlingLegalBalls: integer('bowling_legal_balls').notNull().default(0),
      runsConceded: integer('runs_conceded').notNull().default(0),
      wicketsTaken: integer('wickets_taken').notNull().default(0),
    },
    (table) => ({
      matchPlayerIdx: uniqueIndex('match_innings_player_idx').on(
        table.matchId,
        table.innings,
        table.playerName
      ),
    })
  );
  
  export const balls = pgTable(
    'balls',
    {
      id: serial('id').primaryKey(),
      matchId: text('match_id')
        .notNull()
        .references(() => matches.id, { onDelete: 'cascade' }),
      seq: integer('seq').notNull(),
      innings: integer('innings').notNull(),
      overNumber: integer('over_number').notNull(), // 0-indexed over (0 = 1st over)
      ballInOver: integer('ball_in_over').notNull(), // 1..6 for legal balls
      overDisplay: text('over_display').notNull(), // e.g., "0.1", "1.0"
      batterName: text('batter_name').notNull(),
      bowlerName: text('bowler_name').notNull(),
      runsBatter: integer('runs_batter').notNull().default(0),
      runsExtras: integer('runs_extras').notNull().default(0),
      extraType: text('extra_type', {
        enum: ['none', 'wide', 'noBall', 'bye', 'legBye'],
      })
        .notNull()
        .default('none'),
      isLegal: boolean('is_legal').notNull().default(true),
      isWicket: boolean('is_wicket').notNull().default(false),
      wicketType: text('wicket_type'),
      commentary: text('commentary').notNull(),
      scoreboardSnapshot: jsonb('scoreboard_snapshot').notNull(),
      createdAt: timestamp('created_at').defaultNow().notNull(),
    },
    (table) => ({
      matchSeqUnique: uniqueIndex('balls_match_seq_idx').on(table.matchId, table.seq),
      matchSeqQueryIdx: index('balls_match_seq_asc_idx').on(table.matchId, table.seq),
    })
  );
  
  export const predictions = pgTable(
    'predictions',
    {
      id: serial('id').primaryKey(),
      matchId: text('match_id')
        .notNull()
        .references(() => matches.id, { onDelete: 'cascade' }),
      userId: integer('user_id')
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
      innings: integer('innings').notNull(),
      over: integer('over').notNull(), // 1-indexed over number (Over 1, Over 2, etc.)
      bucket: text('bucket', { enum: ['0-5', '6-10', '11+'] }).notNull(),
      status: text('status', { enum: ['pending', 'settled'] }).notNull().default('pending'),
      actualRuns: integer('actual_runs'),
      pointsAwarded: integer('points_awarded').notNull().default(0),
      createdAt: timestamp('created_at').defaultNow().notNull(),
    },
    (table) => ({
      uniqueUserOverPrediction: uniqueIndex('pred_match_user_innings_over_idx').on(
        table.matchId,
        table.userId,
        table.innings,
        table.over
      ),
    })
  );
  
  export const chatMessages = pgTable('chat_messages', {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userName: text('user_name').notNull(),
    userRole: text('user_role').notNull(),
    text: text('text').notNull(),
    flagged: boolean('flagged').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  });