import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { matches } from '../db/schema.js';
import { resetDemoMatch } from '../db/seed.js';
import { publishMatchEvent } from '../redis/index.js';
import { buildScoreboardSnapshot, DeliveryInput, processDelivery } from './matchEngine.js';

class MatchSimulator {
  private timers = new Map<string, NodeJS.Timeout>();
  private inFlight = new Set<string>();
  private pausedMatches = new Set<string>();

  public isRunning(matchId: string): boolean {
    return this.timers.has(matchId) && !this.pausedMatches.has(matchId);
  }

  public start(matchId = 'demo', intervalMs = config.SIMULATOR_INTERVAL_MS): void {
    this.pausedMatches.delete(matchId);
    if (this.timers.has(matchId)) return;

    const timer = setInterval(() => {
      void this.tick(matchId);
    }, intervalMs);

    this.timers.set(matchId, timer);
  }

  public stop(matchId = 'demo'): void {
    this.pausedMatches.add(matchId);
    const timer = this.timers.get(matchId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(matchId);
    }
  }

  public async reset(matchId = 'demo'): Promise<void> {
    await resetDemoMatch(matchId);
    const scoreboard = await buildScoreboardSnapshot(matchId);
    await publishMatchEvent(matchId, {
      type: 'match_reset',
      matchId,
      scoreboard,
    });
  }

  public async tick(matchId = 'demo'): Promise<unknown> {
    if (this.inFlight.has(matchId)) return null;
    this.inFlight.add(matchId);

    try {
      const match = await db.query.matches.findFirst({
        where: eq(matches.id, matchId),
      });

      if (!match) return null;

      if (match.status === 'completed') {
        // Loop forever: cleanly reset demo match after completion
        await this.reset(matchId);
        return { reset: true };
      }

      const delivery = this.generateRealisticDelivery();
      return await processDelivery(matchId, delivery);
    } catch (err) {
      console.error(`[Simulator:${matchId}] Error on tick:`, err);
      return null;
    } finally {
      this.inFlight.delete(matchId);
    }
  }

  private generateRealisticDelivery(): DeliveryInput {
    const roll = Math.random();

    if (roll < 0.28) {
      return { runsBatter: 0, runsExtras: 0, extraType: 'none', isWicket: false };
    }
    if (roll < 0.62) {
      return { runsBatter: 1, runsExtras: 0, extraType: 'none', isWicket: false };
    }
    if (roll < 0.74) {
      return { runsBatter: 2, runsExtras: 0, extraType: 'none', isWicket: false };
    }
    if (roll < 0.86) {
      return { runsBatter: 4, runsExtras: 0, extraType: 'none', isWicket: false };
    }
    if (roll < 0.92) {
      return { runsBatter: 6, runsExtras: 0, extraType: 'none', isWicket: false };
    }
    if (roll < 0.95) {
      return { runsBatter: 0, runsExtras: 1, extraType: 'wide', isWicket: false };
    }
    if (roll < 0.97) {
      return { runsBatter: 1, runsExtras: 1, extraType: 'noBall', isWicket: false };
    }
    const wicketTypes = ['Caught', 'Bowled', 'LBW', 'Caught Behind'];
    const wicketType = wicketTypes[Math.floor(Math.random() * wicketTypes.length)];
    return {
      runsBatter: 0,
      runsExtras: 0,
      extraType: 'none',
      isWicket: true,
      wicketType,
    };
  }
}

export const simulator = new MatchSimulator();