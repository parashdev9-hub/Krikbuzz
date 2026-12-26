export type PredictionBucket = '0-5' | '6-10' | '11+';

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

export function calculateRunRate(runs: number, legalBalls: number): string {
  if (legalBalls === 0) return '0.00';
  const overs = legalBalls / 6;
  return (runs / overs).toFixed(2);
}

export function calculateStrikeRate(runs: number, ballsFaced: number): string {
  if (ballsFaced === 0) return '0.00';
  return ((runs / ballsFaced) * 100).toFixed(2);
}

export function calculateEconomy(runsConceded: number, legalBalls: number): string {
  if (legalBalls === 0) return '0.00';
  const overs = legalBalls / 6;
  return (runsConceded / overs).toFixed(2);
}

export function getBucketForRuns(overRuns: number): PredictionBucket {
  if (overRuns <= 5) return '0-5';
  if (overRuns <= 10) return '6-10';
  return '11+';
}

const BUCKET_ORDER: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function scorePredictionBucket(
  predicted: PredictionBucket,
  actualRuns: number
): number {
  const actualBucket = getBucketForRuns(actualRuns);
  const diff = Math.abs(
    BUCKET_ORDER.indexOf(predicted) - BUCKET_ORDER.indexOf(actualBucket)
  );
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}