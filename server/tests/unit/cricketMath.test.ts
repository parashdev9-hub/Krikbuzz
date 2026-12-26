import { describe, expect, it } from 'vitest';
import {
  calculateEconomy,
  calculateRunRate,
  calculateStrikeRate,
  formatOvers,
  getBucketForRuns,
  scorePredictionBucket,
} from '../../src/engine/cricketMath.js';

describe('Cricket Math & Prediction Scoring', () => {
  it('formats legal balls into cricket overs (0.1..0.5, 1.0)', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(7)).toBe('1.1');
  });

  it('computes exact run rate to 2 decimal places and handles 0 legal balls', () => {
    expect(calculateRunRate(12, 0)).toBe('0.00');
    expect(calculateRunRate(8, 6)).toBe('8.00');
    expect(calculateRunRate(10, 9)).toBe('6.67');
  });

  it('computes batter strike rate and bowler economy', () => {
    expect(calculateStrikeRate(12, 6)).toBe('200.00');
    expect(calculateStrikeRate(0, 0)).toBe('0.00');
    expect(calculateEconomy(12, 12)).toBe('6.00');
  });

  it('scores prediction buckets (+10 exact, +3 adjacent, 0 otherwise)', () => {
    expect(getBucketForRuns(3)).toBe('0-5');
    expect(getBucketForRuns(8)).toBe('6-10');
    expect(getBucketForRuns(14)).toBe('11+');

    expect(scorePredictionBucket('0-5', 4)).toBe(10);
    expect(scorePredictionBucket('0-5', 8)).toBe(3);
    expect(scorePredictionBucket('0-5', 15)).toBe(0);
  });
});