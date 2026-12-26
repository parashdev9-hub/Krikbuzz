'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { BallEvent, InningsSummary, ScoreboardSnapshot } from '@/lib/types';

interface Props {
  balls: BallEvent[];
  scoreboard: ScoreboardSnapshot | null;
  inningsSummaries: InningsSummary[];
}

function getBallPill(ball: BallEvent): { label: string; classes: string } {
  if (ball.isWicket) {
    return {
      label: 'W',
      classes: 'bg-rose-600 text-white border-rose-400 shadow-sm shadow-rose-600/40',
    };
  }
  if (ball.extraType === 'wide') {
    return {
      label: 'WD',
      classes: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    };
  }
  if (ball.extraType === 'noBall') {
    return {
      label: 'NB',
      classes: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    };
  }
  if (ball.runsBatter === 6) {
    return {
      label: '6',
      classes: 'bg-amber-500 text-slate-950 border-amber-300 font-black',
    };
  }
  if (ball.runsBatter === 4) {
    return {
      label: '4',
      classes: 'bg-emerald-500 text-slate-950 border-emerald-300 font-black',
    };
  }
  const total = ball.runsBatter + ball.runsExtras;
  return {
    label: String(total),
    classes:
      total === 0
        ? 'bg-slate-800/90 text-slate-400 border-slate-700'
        : 'bg-slate-700/80 text-slate-100 border-slate-600',
  };
}

function isMeaningfulSummary(summary: InningsSummary): boolean {
  const nonEmptyBullets = summary.bullets.map((b) => b.trim()).filter(Boolean);
  if (nonEmptyBullets.length === 0) return false;

  const joined = nonEmptyBullets.join(' ');
  const isAllZeroPlaceholder =
    joined.includes('0/0 in 0.0 overs') &&
    joined.includes('scored 0 (0 balls') &&
    joined.includes('0 wicket(s) for 0 runs');

  return !isAllZeroPlaceholder;
}

export function CommentaryTab({ balls, scoreboard, inningsSummaries }: Props) {
  const [scorecardOpen, setScorecardOpen] = useState(true);
  const recentBalls = [...balls].reverse().slice(0, 40);

  // Deduplicate by innings (preferring later entries) and hide unstarted zeroed summaries
  const dedupedByInnings = new Map<number, InningsSummary>();
  for (const summary of inningsSummaries) {
    if (isMeaningfulSummary(summary)) {
      dedupedByInnings.set(summary.innings, summary);
    }
  }
  const visibleSummaries = Array.from(dedupedByInnings.values()).sort(
    (a, b) => a.innings - b.innings
  );

  return (
    <div className="space-y-3">
      {/* AI Innings Summary Banner */}
      {visibleSummaries.map((summary) => (
        <div
          key={summary.innings}
          className="rounded-2xl bg-gradient-to-br from-emerald-950/70 to-[#131A2A] border border-emerald-500/35 p-3.5"
        >
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-400 mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            Innings {summary.innings} AI Summary
          </div>
          <ul className="space-y-1.5 text-xs text-slate-200 list-disc pl-4">
            {summary.bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        </div>
      ))}

      {/* Expandable Full Batting & Bowling Scorecard */}
      {scoreboard && (
        <div className="rounded-2xl bg-[#131A2A] border border-slate-800 overflow-hidden">
          <button
            type="button"
            aria-expanded={scorecardOpen}
            onClick={() => setScorecardOpen((v) => !v)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-800/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-emerald-500"
          >
            <span>
              Full Scorecard ({scoreboard.battingTeam} & {scoreboard.bowlingTeam})
            </span>
            {scorecardOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {scorecardOpen && (
            <div className="px-3.5 pb-3.5 space-y-3 border-t border-slate-800">
              <div className="overflow-x-auto pt-2">
                <table className="w-full text-xs text-left">
                  <thead className="text-[11px] uppercase text-slate-500 border-b border-slate-800">
                    <tr>
                      <th className="py-1.5">Batter</th>
                      <th className="py-1.5 text-right">R</th>
                      <th className="py-1.5 text-right">B</th>
                      <th className="py-1.5 text-right">4s</th>
                      <th className="py-1.5 text-right">6s</th>
                      <th className="py-1.5 text-right">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {scoreboard.batters.map((b) => (
                      <tr key={b.id} className={b.isStriker ? 'bg-emerald-500/5' : ''}>
                        <td className="py-1.5 pr-2">
                          <div className="font-semibold text-slate-100">
                            {b.name}
                            {b.isStriker ? '*' : ''}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {b.isOut
                              ? b.dismissalText
                              : b.isStriker || b.isNonStriker
                              ? 'batting'
                              : 'yet to bat'}
                          </div>
                        </td>
                        <td className="py-1.5 text-right font-bold text-white tabular-nums">{b.runs}</td>
                        <td className="py-1.5 text-right text-slate-400 tabular-nums">{b.balls}</td>
                        <td className="py-1.5 text-right text-slate-400 tabular-nums">{b.fours}</td>
                        <td className="py-1.5 text-right text-slate-400 tabular-nums">{b.sixes}</td>
                        <td className="py-1.5 text-right text-slate-300 tabular-nums">{b.strikeRate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto pt-1 border-t border-slate-800">
                <table className="w-full text-xs text-left">
                  <thead className="text-[11px] uppercase text-slate-500 border-b border-slate-800">
                    <tr>
                      <th className="py-1.5">Bowler</th>
                      <th className="py-1.5 text-right">O</th>
                      <th className="py-1.5 text-right">R</th>
                      <th className="py-1.5 text-right">W</th>
                      <th className="py-1.5 text-right">ECON</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {scoreboard.bowlers.map((bw) => (
                      <tr key={bw.id} className={bw.isCurrentBowler ? 'bg-emerald-500/5' : ''}>
                        <td className="py-1.5 font-semibold text-slate-100">
                          {bw.name}
                          {bw.isCurrentBowler ? ' •' : ''}
                        </td>
                        <td className="py-1.5 text-right text-slate-300 tabular-nums">{bw.overs}</td>
                        <td className="py-1.5 text-right text-slate-300 tabular-nums">{bw.runs}</td>
                        <td className="py-1.5 text-right font-bold text-white tabular-nums">{bw.wickets}</td>
                        <td className="py-1.5 text-right text-slate-400 tabular-nums">{bw.economy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Ball-by-Ball Commentary Feed */}
      <div className="rounded-2xl bg-[#131A2A] border border-slate-800 p-3.5">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
            Ball-by-Ball Commentary
          </h3>
          <span className="text-[11px] text-slate-500">{balls.length} balls</span>
        </div>

        {recentBalls.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            Waiting for first delivery from the middle...
          </p>
        ) : (
          <ul className="space-y-2.5">
            {recentBalls.map((ball) => {
              const pill = getBallPill(ball);
              return (
                <li
                  key={ball.seq}
                  className="flex items-start gap-2.5 rounded-xl bg-[#0B0F19]/80 border border-slate-800/80 p-2.5"
                >
                  <div className="flex flex-col items-center gap-1 shrink-0 w-10">
                    <span className="text-[11px] font-mono font-bold text-slate-400">
                      {ball.overDisplay}
                    </span>
                    <span
                      className={`inline-flex h-6 min-w-[26px] px-1.5 items-center justify-center rounded-full text-[11px] font-bold border ${pill.classes}`}
                    >
                      {pill.label}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-200">{ball.commentary}</p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}