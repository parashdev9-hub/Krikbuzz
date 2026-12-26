'use client';

import { FormEvent, useState } from 'react';
import { LogOut, Sparkles, UserCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { AuthUser } from '@/lib/types';

interface Props {
  user: AuthUser | null;
  onAuthSuccess: (token: string, user: AuthUser) => void;
  onLogout: () => void;
}

export function AuthBar({ user, onAuthSuccess, onLogout }: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleDemoFanLogin = async () => {
    setBusy(true);
    setError('');
    try {
      const stamp = Date.now().toString().slice(-5);
      const res = await api.signup(
        `Fan_${stamp}`,
        `demo_fan_${stamp}@krikbuzz.live`,
        'password123'
      );
      onAuthSuccess(res.token, res.user);
      setOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.signup(name || 'Cricket Fan', email, password);
      onAuthSuccess(res.token, res.user);
      setOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-[#131A2A] border-b border-slate-800 px-3 py-2.5">
      <div className="max-w-2xl mx-auto flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 font-black text-xs border border-emerald-500/30">
            KB
          </span>
          <span className="font-extrabold tracking-tight text-sm text-slate-100">
            KRIKBUZZ <span className="text-emerald-400">LIVE</span>
          </span>
        </div>

        {user ? (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-slate-800/90 px-2.5 py-1 rounded-full border border-slate-700">
              <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              {user.name}
            </span>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleDemoFanLogin}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs px-2.5 py-1.5 transition focus:outline-none focus:ring-2 focus:ring-emerald-300 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {busy ? 'Joining...' : 'Demo Fan Login'}
            </button>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-slate-200 text-xs font-semibold px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {open ? 'Close' : 'Sign In'}
            </button>
          </div>
        )}
      </div>

      {!user && open && (
        <form
          onSubmit={handleSubmit}
          className="max-w-2xl mx-auto mt-3 pt-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2"
        >
          {mode === 'signup' && (
            <input
              type="text"
              required
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-lg bg-[#0B0F19] border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          )}
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-lg bg-[#0B0F19] border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-lg bg-[#0B0F19] border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <div className="flex gap-1.5">
            <button
              type="submit"
              disabled={busy}
              className="flex-1 rounded-lg bg-emerald-500 text-slate-950 font-bold text-xs py-1.5 hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-300"
            >
              {mode === 'login' ? 'Login' : 'Create'}
            </button>
            <button
              type="button"
              onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
              className="rounded-lg border border-slate-700 px-2 text-[11px] text-slate-300 hover:bg-slate-800"
            >
              {mode === 'login' ? 'Sign Up' : 'Login'}
            </button>
          </div>
          {error && (
            <p className="sm:col-span-4 text-xs text-rose-400" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}