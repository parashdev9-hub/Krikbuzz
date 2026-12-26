import { ScoreboardSnapshot } from './types';

export function mergeScoreboard(
  prev: ScoreboardSnapshot | null,
  incoming: Partial<ScoreboardSnapshot> | null | undefined
): ScoreboardSnapshot | null {
  if (!incoming) return prev;

  const nextBatters = Array.isArray(incoming.batters)
    ? incoming.batters
    : prev?.batters ?? [];
  const nextBowlers = Array.isArray(incoming.bowlers)
    ? incoming.bowlers
    : prev?.bowlers ?? [];
  const nextExtras = {
    total: 0,
    wide: 0,
    noBall: 0,
    bye: 0,
    legBye: 0,
    ...(prev?.extras ?? {}),
    ...(incoming.extras ?? {}),
  };

  if (!prev && (!Array.isArray(incoming.batters) || !Array.isArray(incoming.bowlers))) {
    return null;
  }

  return {
    ...(prev as ScoreboardSnapshot),
    ...incoming,
    batters: nextBatters,
    bowlers: nextBowlers,
    extras: nextExtras,
  };
}