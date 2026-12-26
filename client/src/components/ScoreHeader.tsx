'use client';

import { Bell, BellOff, WifiOff } from 'lucide-react';
import { ConnectionState } from '@/hooks/useMatchStream';
import { ScoreboardSnapshot } from '@/lib/types';

interface Props {
  scoreboard: ScoreboardSnapshot | null;
  isLoading: boolean;
  connectionState: ConnectionState;
  lastSeq: number;
  wicketAlertsEnabled: boolean;
  onToggleWicketAlerts: () => void;
}

export function ScoreHeader({
  scoreboard,
  isLoading,
  connectionState,
  lastSeq,
  wicketAlertsEnabled,
  onToggleWicketAlerts,
}: Props) {
  if (isLoading && !scoreboard) {
    return (
      <section aria-label="Loading live scoreboard" className="sticky top-0 z-30 bg-[#0B0F19]/95 backdrop-blur border-b border-slate-800 px-3 py-3">
        <div className="max-w-2xl mx-auto rounded-2xl bg-[#131A2A] border border-slate-800 p-4 animate-pulse space-y-3">
          <div className="h-4 w-40 bg-slate-800 rounded" />
          <div className="h-8 w-52 bg-slate-800 rounded" />
          <div className="h-3 w-full bg-slate-800 rounded" />
        </div>
      </section>
    );
  }

  if (!scoreboard) return null;
  const batters = Array.isArray(scoreboard.batters) ? scoreboard.batters : [];
  const bowlers = Array.isArray(scoreboard.bowlers) ? scoreboard.bowlers : [];


  const striker = batters.find((b) => b.isStriker);
  const nonStriker = batters.find((b) => b.isNonStriker);
  const bowler = bowlers.find((b) => b.isCurrentBowler);
 

 

  return (
    <section
      aria-label="Live Match Scoreboard"
      className="sticky top-0 z-30 bg-[#0B0F19]/95 backdrop-blur border-b border-slate-800/90 px-3 py-2.5"
    >
      <div className="max-w-2xl mx-auto rounded-2xl bg-[#131A2A] border border-slate-800 p-3.5 shadow-xl">
        {/* Top Metadata & Stream Status */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 truncate">
              Innings {scoreboard.currentInnings} • {scoreboard.title}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleWicketAlerts}
              aria-pressed={wicketAlertsEnabled}
              title={wicketAlertsEnabled ? 'Wicket alerts ON' : 'Enable wicket push alerts'}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold border transition focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                wicketAlertsEnabled
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:text-slate-200'
              }`}
            >
              {wicketAlertsEnabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
              <span className="hidden sm:inline">Wickets</span>
            </button>

            {connectionState === 'live' && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                LIVE
              </span>
            )}
            {connectionState === 'reconnecting' && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                RECONNECTING...
              </span>
            )}
            {connectionState === 'offline' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/40 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                <WifiOff className="w-3 h-3" />
                OFFLINE
              </span>
            )}
          </div>
        </div>

        {/* Score & Run Rate */}
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-slate-400">
              {scoreboard.battingTeam}{' '}
              <span className="text-slate-600">vs {scoreboard.bowlingTeam}</span>
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-3xl font-black tracking-tight text-white tabular-nums">
                {scoreboard.runs}/{scoreboard.wickets}
              </span>
              <span className="text-sm font-semibold text-slate-400 tabular-nums">
                ({scoreboard.overs} ov)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-right">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-500">CRR</div>
              <div className="text-sm font-extrabold text-slate-100 tabular-nums">
                {scoreboard.runRate}
              </div>
            </div>
            {scoreboard.targetRuns !== null && (
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500">Target</div>
                <div className="text-sm font-extrabold text-amber-300 tabular-nums">
                  {scoreboard.targetRuns}
                </div>
              </div>
            )}
            <div className="hidden sm:block">
              <div className="text-[10px] font-bold uppercase text-slate-500">Seq</div>
              <div className="text-xs font-mono text-slate-400">#{lastSeq}</div>
            </div>
          </div>
        </div>

        {scoreboard.resultText && (
          <div className="mt-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-xs font-bold text-emerald-300">
            {scoreboard.resultText}
          </div>
        )}

        {/* Active Batters & Bowler Strip */}
        <div className="mt-2.5 pt-2 border-t border-slate-800/90 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
          <div className="truncate">
            <span className="text-emerald-400 font-bold">▸ </span>
            <span className="font-semibold text-slate-100">{striker?.name ?? '—'}</span>{' '}
            <span className="text-slate-400 tabular-nums">
              {striker ? `${striker.runs}(${striker.balls})` : ''}
            </span>
          </div>
          <div className="truncate">
            <span className="text-slate-400 font-medium">{nonStriker?.name ?? '—'}</span>{' '}
            <span className="text-slate-500 tabular-nums">
              {nonStriker ? `${nonStriker.runs}(${nonStriker.balls})` : ''}
            </span>
          </div>
          <div className="col-span-2 sm:col-span-1 sm:text-right truncate text-slate-300">
            <span className="text-slate-500">Bowl: </span>
            <span className="font-semibold">{bowler?.name ?? '—'}</span>{' '}
            <span className="text-slate-400 tabular-nums">
              {bowler ? `${bowler.wickets}-${bowler.runs} (${bowler.overs})` : ''}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}