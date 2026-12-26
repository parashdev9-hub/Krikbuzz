'use client';

import { useEffect, useState } from 'react';
import { Lock, Target } from 'lucide-react';
import { api } from '@/lib/api';
import { PredictionBucket, ScoreboardSnapshot } from '@/lib/types';

interface Props {
  matchId: string;
  token: string | null;
  scoreboard: ScoreboardSnapshot | null;
}

const BUCKETS: { value: PredictionBucket; label: string }[] = [
  { value: '0-5', label: '0–5 Runs' },
  { value: '6-10', label: '6–10 Runs' },
  { value: '11+', label: '11+ Runs' },
];

export function PredictionCard({ matchId, token, scoreboard }: Props) {
  const currentOverInProgress = scoreboard ? Math.floor(scoreboard.legalBalls / 6) + 1 : 1;
  const upcomingOver = currentOverInProgress + 1;

  const [targetOver, setTargetOver] = useState<number>(upcomingOver);
  const [submittedMap, setSubmittedMap] = useState<Record<string, PredictionBucket>>({});
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [isError, setIsError] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    setTargetOver((prev) => (prev < upcomingOver ? upcomingOver : prev));
  }, [upcomingOver]);

  if (!scoreboard) return null;

  const key = `${scoreboard.currentInnings}:${targetOver}`;
  const existingPick = submittedMap[key];
  const isOverLocked =
    scoreboard.status === 'completed' ||
    (scoreboard.legalBalls > 0 && targetOver <= Math.ceil(scoreboard.legalBalls / 6));

  const handlePick = async (bucket: PredictionBucket) => {
    if (!token) {
      setIsError(true);
      setStatusMsg('Tap "Demo Fan Login" above to lock in over predictions.');
      return;
    }
    if (isOverLocked || existingPick || submitting) return;

    setSubmitting(true);
    setStatusMsg('');
    setIsError(false);

    try {
      await api.submitPrediction(matchId, token, {
        innings: scoreboard.currentInnings,
        over: targetOver,
        bucket,
      });
      setSubmittedMap((prev) => ({ ...prev, [key]: bucket }));
      setStatusMsg(`Locked "${bucket}" for Over ${targetOver}. Settles on ball .6!`);
    } catch (err) {
      setIsError(true);
      setStatusMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Over-by-Over Prediction"
      className="rounded-2xl bg-[#131A2A] border border-slate-800 p-3.5 shadow-lg"
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <Target className="w-4 h-4 text-emerald-400" />
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
            Predict Over {targetOver} Runs
          </h2>
        </div>
        <span className="text-[11px] text-slate-400">
          Exact <strong className="text-emerald-400">+10</strong> • Adjacent{' '}
          <strong className="text-amber-300">+3</strong>
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {BUCKETS.map((b) => {
          const isPicked = existingPick === b.value;
          const disabled = isOverLocked || Boolean(existingPick) || submitting;
          return (
            <button
              key={b.value}
              type="button"
              disabled={disabled}
              onClick={() => handlePick(b.value)}
              className={`rounded-xl py-2.5 px-2 text-xs font-bold border transition flex items-center justify-center gap-1 focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                isPicked
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                  : isOverLocked
                  ? 'bg-slate-900/80 text-slate-500 border-slate-800 cursor-not-allowed'
                  : 'bg-[#0B0F19] hover:bg-slate-800 text-slate-100 border-slate-700'
              }`}
            >
              {isOverLocked && !isPicked && <Lock className="w-3 h-3 text-slate-500" />}
              <span>{b.label}</span>
            </button>
          );
        })}
      </div>

      {statusMsg && (
        <p
          role="status"
          className={`mt-2 text-xs font-medium ${isError ? 'text-rose-400' : 'text-emerald-400'}`}
        >
          {statusMsg}
        </p>
      )}
    </section>
  );
}