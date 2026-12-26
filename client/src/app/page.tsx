'use client';

import { KeyboardEvent, useEffect, useState } from 'react';
import { Bot, MessageSquare, Radio, Trophy } from 'lucide-react';
import { AskMatchTab } from '@/components/AskMatchTab';
import { AuthBar } from '@/components/AuthBar';
import { ChatTab } from '@/components/ChatTab';
import { CommentaryTab } from '@/components/CommentaryTab';
import { LeaderboardTab } from '@/components/LeaderboardTab';
import { PredictionCard } from '@/components/PredictionCard';
import { ScoreHeader } from '@/components/ScoreHeader';
import { useMatchStream } from '@/hooks/useMatchStream';
import { AuthUser } from '@/lib/types';

const MATCH_ID = 'demo';

type TabKey = 'commentary' | 'chat' | 'ask' | 'leaderboard';

const TABS: { key: TabKey; label: string; icon: typeof Radio }[] = [
  { key: 'commentary', label: 'Live & Card', icon: Radio },
  { key: 'chat', label: 'Fan Chat', icon: MessageSquare },
  { key: 'ask', label: 'Ask Match', icon: Bot },
  { key: 'leaderboard', label: 'Leaders', icon: Trophy },
];

export default function MatchCentrePage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('commentary');
  const [wicketAlerts, setWicketAlerts] = useState<boolean>(false);

  useEffect(() => {
    const savedToken = localStorage.getItem('kb_token');
    const savedUser = localStorage.getItem('kb_user');
    if (savedToken && savedUser) {
      setToken(savedToken);
      setUser(JSON.parse(savedUser) as AuthUser);
    }
  }, []);

  const {
    connectionState,
    isInitialLoading,
    scoreboard,
    balls,
    leaderboard,
    chatMessages,
    inningsSummaries,
    wicketBanner,
    settlementToast,
    lastSeq,
  } = useMatchStream(MATCH_ID, user?.id ?? null, wicketAlerts);

  const handleAuthSuccess = (nextToken: string, nextUser: AuthUser) => {
    localStorage.setItem('kb_token', nextToken);
    localStorage.setItem('kb_user', JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  };

  const handleLogout = () => {
    localStorage.removeItem('kb_token');
    localStorage.removeItem('kb_user');
    setToken(null);
    setUser(null);
  };

  const toggleWicketAlerts = async () => {
    const next = !wicketAlerts;
    setWicketAlerts(next);
    if (next && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.key === activeTab);
    if (e.key === 'ArrowRight') {
      const next = TABS[(idx + 1) % TABS.length].key;
      setActiveTab(next);
      document.getElementById(`tab-${next}`)?.focus();
    } else if (e.key === 'ArrowLeft') {
      const prev = TABS[(idx - 1 + TABS.length) % TABS.length].key;
      setActiveTab(prev);
      document.getElementById(`tab-${prev}`)?.focus();
    }
  };

  return (
    <div className="min-h-screen pb-10">
      <AuthBar user={user} onAuthSuccess={handleAuthSuccess} onLogout={handleLogout} />

      <ScoreHeader
        scoreboard={scoreboard}
        isLoading={isInitialLoading}
        connectionState={connectionState}
        lastSeq={lastSeq}
        wicketAlertsEnabled={wicketAlerts}
        onToggleWicketAlerts={toggleWicketAlerts}
      />

      <main className="max-w-2xl mx-auto px-3 pt-3 space-y-3">
        {/* Wicket Push Alert Banner */}
        {wicketBanner && (
          <div
            role="status"
            className="rounded-xl bg-rose-600/20 border border-rose-500/50 px-3.5 py-2.5 text-xs font-bold text-rose-200 shadow-lg"
          >
            🚨 {wicketBanner}
          </div>
        )}

        {/* Prediction Settlement Toast (+10 / +3 pts) */}
        {settlementToast && (
          <div
            role="status"
            className="rounded-xl bg-emerald-500/20 border border-emerald-400/50 px-3.5 py-2.5 text-xs font-bold text-emerald-200 shadow-lg"
          >
            🎯 {settlementToast}
          </div>
        )}

        {/* Pinned Over-by-Over Prediction Card */}
        <PredictionCard matchId={MATCH_ID} token={token} scoreboard={scoreboard} />

        {/* ARIA Accessible 4-Tab Navigation */}
        <div
          role="tablist"
          aria-label="Match Centre Sections"
          onKeyDown={handleTabKeyDown}
          className="grid grid-cols-4 gap-1 rounded-2xl bg-[#131A2A] border border-slate-800 p-1"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                id={`tab-${tab.key}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls={`panel-${tab.key}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                  selected
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active TabPanel */}
        <div
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
        >
          {activeTab === 'commentary' && (
            <CommentaryTab
              balls={balls}
              scoreboard={scoreboard}
              inningsSummaries={inningsSummaries}
            />
          )}
          {activeTab === 'chat' && (
            <ChatTab matchId={MATCH_ID} token={token} messages={chatMessages} />
          )}
          {activeTab === 'ask' && <AskMatchTab matchId={MATCH_ID} />}
          {activeTab === 'leaderboard' && (
            <LeaderboardTab leaderboard={leaderboard} currentUserId={user?.id ?? null} />
          )}
        </div>
      </main>
    </div>
  );
}