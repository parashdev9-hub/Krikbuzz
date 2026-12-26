'use client';

import { Trophy } from 'lucide-react';
import { LeaderboardEntry } from '@/lib/types';

interface Props {
  leaderboard: LeaderboardEntry[];
  currentUserId: number | null;
}

export function LeaderboardTab({ leaderboard, currentUserId }: Props) {
  return (
    <div className="rounded-2xl bg-[#131A2A] border border-slate-800 p-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Trophy className="w-4 h-4 text-amber-400" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
            Prediction Standings
          </h3>
        </div>
        <span className="text-[11px] text-slate-500">Auto-updates each over</span>
      </div>

      {leaderboard.length === 0 ? (
        <p className="text-xs text-slate-400 py-8 text-center">
          No settled over predictions yet. Lock in an over above to climb the board!
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-[11px] uppercase text-slate-500 border-b border-slate-800">
              <tr>
                <th className="py-2">Rank</th>
                <th className="py-2">Fan</th>
                <th className="py-2 text-right">Exact</th>
                <th className="py-2 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {leaderboard.map((entry) => {
                const isMe = currentUserId !== null && entry.userId === currentUserId;
                return (
                  <tr
                    key={entry.userId}
                    className={isMe ? 'bg-emerald-500/15 text-emerald-200' : ''}
                  >
                    <td className="py-2 font-black text-slate-300">#{entry.rank}</td>
                    <td className="py-2 font-semibold">
                      {entry.name}{' '}
                      {isMe && (
                        <span className="ml-1 rounded bg-emerald-500/30 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          YOU
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right text-slate-400 tabular-nums">
                      {entry.exactHits}
                    </td>
                    <td className="py-2 text-right font-extrabold text-white tabular-nums">
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}