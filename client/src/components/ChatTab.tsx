'use client';

import { FormEvent, useState } from 'react';
import { AlertTriangle, Send, ShieldBan } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { ChatMessage } from '@/lib/types';

interface Props {
  matchId: string;
  token: string | null;
  messages: ChatMessage[];
}

const REACTION_CHIPS = ['SIX! 🔥', 'BOWLED HIM! 🎯', 'WHAT A MATCH! 🙌'];

export function ChatTab({ matchId, token, messages }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [alertState, setAlertState] = useState<{ type: 'mod' | 'rate' | 'err'; text: string } | null>(
    null
  );

  const postMessage = async (body: string) => {
    if (!token || !body.trim() || sending) return;
    setSending(true);
    setAlertState(null);

    try {
      await api.sendChat(matchId, token, body.trim());
      setText('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        setAlertState({
          type: 'mod',
          text: 'Blocked by AI Moderation: Keep match chat respectful and free of abuse.',
        });
      } else if (err instanceof ApiError && err.status === 429) {
        setAlertState({
          type: 'rate',
          text: 'Slow down! Rate limit reached (max 5 messages per 10 seconds).',
        });
      } else {
        setAlertState({ type: 'err', text: (err as Error).message });
      }
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void postMessage(text);
  };

  return (
    <div className="rounded-2xl bg-[#131A2A] border border-slate-800 p-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
          Live Fan Chat
        </h3>
        <span className="text-[11px] text-slate-500">AI Moderated • 5/10s</span>
      </div>

      {/* 1-Tap Reaction Chips */}
      <div className="flex flex-wrap gap-1.5">
        {REACTION_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={!token || sending}
            onClick={() => void postMessage(chip)}
            className="rounded-full bg-[#0B0F19] hover:bg-slate-800 border border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-200 transition focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-40"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Chat Stream */}
      <div className="h-64 overflow-y-auto rounded-xl bg-[#0B0F19] border border-slate-800/90 p-2.5 space-y-2">
        {messages.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-12">
            No messages yet. Tap a reaction chip or cheer your team!
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="text-xs leading-relaxed">
              <span
                className={`font-bold mr-1.5 ${
                  m.userRole === 'admin' ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {m.userName}:
              </span>
              <span className="text-slate-200">{m.text}</span>
            </div>
          ))
        )}
      </div>

      {/* Moderation (422) / Rate-Limit (429) Banner */}
      {alertState && (
        <div
          role="alert"
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
            alertState.type === 'mod'
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
          }`}
        >
          {alertState.type === 'mod' ? (
            <ShieldBan className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{alertState.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          disabled={!token || sending}
          placeholder={token ? 'Send a message to the stadium...' : 'Use Demo Fan Login to chat'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="flex-1 rounded-xl bg-[#0B0F19] border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!token || sending || !text.trim()}
          aria-label="Send chat message"
          className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3.5 py-2 text-xs inline-flex items-center gap-1 focus:outline-none focus:ring-2 focus:ring-emerald-300 disabled:opacity-40"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}