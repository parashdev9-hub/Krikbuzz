export type UserRole = 'fan' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

export interface BatterStat {
  id: number;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
  isStriker: boolean;
  isNonStriker: boolean;
  isOut: boolean;
  dismissalText: string | null;
}

export interface BowlerStat {
  id: number;
  name: string;
  overs: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  economy: string;
  isCurrentBowler: boolean;
}

export interface ScoreboardSnapshot {
  matchId: string;
  title: string;
  status: 'live' | 'completed';
  currentInnings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: string;
  extras: {
    total: number;
    wide: number;
    noBall: number;
    bye: number;
    legBye: number;
  };
  targetRuns: number | null;
  resultText: string | null;
  batters: BatterStat[];
  bowlers: BowlerStat[];
}

export interface BallEvent {
  id?: number;
  matchId: string;
  seq: number;
  innings: number;
  overNumber: number;
  ballInOver: number;
  overDisplay: string;
  batterName: string;
  bowlerName: string;
  runsBatter: number;
  runsExtras: number;
  extraType: 'none' | 'wide' | 'noBall' | 'bye' | 'legBye';
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  commentary: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface PredictionRecord {
  id: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'settled';
  actualRuns: number | null;
  pointsAwarded: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  name: string;
  email: string;
  points: number;
  predictionsCount: number;
  exactHits: number;
}

export interface ChatMessage {
  id: number;
  matchId: string;
  userId: number;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface InningsSummary {
  innings: number;
  bullets: string[];
}