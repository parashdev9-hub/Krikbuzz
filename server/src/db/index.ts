import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { config } from '../config.js';
import * as schema from './schema.js';

export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: 20,
});

export const db = drizzle(pool, { schema });

export async function ensureSchema(): Promise<void> {
  // Idempotent DDL bootstrap so server runs cleanly even before running drizzle-kit push
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'fan',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      team_a TEXT NOT NULL,
      team_b TEXT NOT NULL,
      overs_limit INTEGER NOT NULL DEFAULT 5,
      status TEXT NOT NULL DEFAULT 'live',
      current_innings INTEGER NOT NULL DEFAULT 1,
      batting_team TEXT NOT NULL,
      bowling_team TEXT NOT NULL,
      runs INTEGER NOT NULL DEFAULT 0,
      wickets INTEGER NOT NULL DEFAULT 0,
      legal_balls INTEGER NOT NULL DEFAULT 0,
      extras_wide INTEGER NOT NULL DEFAULT 0,
      extras_no_ball INTEGER NOT NULL DEFAULT 0,
      extras_bye INTEGER NOT NULL DEFAULT 0,
      extras_leg_bye INTEGER NOT NULL DEFAULT 0,
      target_runs INTEGER,
      result_text TEXT,
      last_seq INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS player_stats (
      id SERIAL PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      innings INTEGER NOT NULL DEFAULT 1,
      player_name TEXT NOT NULL,
      team TEXT NOT NULL,
      batting_order INTEGER NOT NULL DEFAULT 99,
      is_striker BOOLEAN NOT NULL DEFAULT FALSE,
      is_non_striker BOOLEAN NOT NULL DEFAULT FALSE,
      is_out BOOLEAN NOT NULL DEFAULT FALSE,
      dismissal_text TEXT,
      runs_scored INTEGER NOT NULL DEFAULT 0,
      balls_faced INTEGER NOT NULL DEFAULT 0,
      fours INTEGER NOT NULL DEFAULT 0,
      sixes INTEGER NOT NULL DEFAULT 0,
      is_current_bowler BOOLEAN NOT NULL DEFAULT FALSE,
      bowling_legal_balls INTEGER NOT NULL DEFAULT 0,
      runs_conceded INTEGER NOT NULL DEFAULT 0,
      wickets_taken INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX IF NOT EXISTS match_innings_player_idx ON player_stats(match_id, innings, player_name);

    CREATE TABLE IF NOT EXISTS balls (
      id SERIAL PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      over_number INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      over_display TEXT NOT NULL,
      batter_name TEXT NOT NULL,
      bowler_name TEXT NOT NULL,
      runs_batter INTEGER NOT NULL DEFAULT 0,
      runs_extras INTEGER NOT NULL DEFAULT 0,
      extra_type TEXT NOT NULL DEFAULT 'none',
      is_legal BOOLEAN NOT NULL DEFAULT TRUE,
      is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
      wicket_type TEXT,
      commentary TEXT NOT NULL,
      scoreboard_snapshot JSONB NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS balls_match_seq_idx ON balls(match_id, seq);
    CREATE INDEX IF NOT EXISTS balls_match_seq_asc_idx ON balls(match_id, seq);

    CREATE TABLE IF NOT EXISTS predictions (
      id SERIAL PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      innings INTEGER NOT NULL,
      over INTEGER NOT NULL,
      bucket TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      actual_runs INTEGER,
      points_awarded INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS pred_match_user_innings_over_idx ON predictions(match_id, user_id, innings, over);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id SERIAL PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      text TEXT NOT NULL,
      flagged BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);
}