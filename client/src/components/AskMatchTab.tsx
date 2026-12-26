'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { Bot, Mic, MicOff, Send } from 'lucide-react';
import { api } from '@/lib/api';

const QUICK_QUESTIONS = [
  'Who is the top scorer?',
  'Best economy bowler?',
  'How many wickets fell?',
];

export function AskMatchTab({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const recognitionRef = useRef<{ start: () => void; stop: () => void } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (SpeechRec) {
      setSpeechSupported(true);
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript ?? '';
        if (transcript) {
          setQuestion(transcript);
          void submitQuestion(transcript);
        }
      };
      rec.onend = () => setListening(false);
      rec.onerror = () => setListening(false);
      recognitionRef.current = rec;
    }
  }, []);

  const submitQuestion = async (q: string) => {
    if (!q.trim() || loading) return;
    setLoading(true);
    try {
      const res = await api.askMatch(matchId, q.trim());
      setAnswer(res.answer);
    } catch (err) {
      setAnswer((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoice = () => {
    if (!recognitionRef.current) return;
    if (listening) {
      recognitionRef.current.stop();
      setListening(false);
    } else {
      setListening(true);
      recognitionRef.current.start();
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <div className="rounded-2xl bg-[#131A2A] border border-slate-800 p-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Bot className="w-4 h-4 text-emerald-400" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
            Ask the Match Analyst
          </h3>
        </div>
        <span className="text-[11px] text-slate-500">Zero-Hallucination Telemetry</span>
      </div>

      {/* Quick-Question Chips */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => {
              setQuestion(q);
              void submitQuestion(q);
            }}
            className="rounded-full bg-[#0B0F19] hover:bg-slate-800 border border-slate-700 px-2.5 py-1 text-xs text-slate-200 transition focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Text + Voice Microphone Form */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          placeholder="Ask any live stat from this match..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          className="flex-1 rounded-xl bg-[#0B0F19] border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        {speechSupported && (
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            className={`rounded-xl border px-3 py-2 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
              listening
                ? 'bg-rose-500/20 border-rose-500 text-rose-300 animate-pulse'
                : 'bg-[#0B0F19] border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        )}
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Submit question"
          className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3.5 py-2 text-xs inline-flex items-center gap-1 focus:outline-none focus:ring-2 focus:ring-emerald-300 disabled:opacity-40"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>

      {loading && (
        <div className="rounded-xl bg-[#0B0F19] border border-slate-800 p-3 text-xs text-slate-400 animate-pulse">
          Querying verified match scorecard...
        </div>
      )}

      {!loading && answer && (
        <div className="rounded-xl bg-[#0B0F19] border-l-4 border-emerald-500 p-3 text-xs leading-relaxed text-slate-100">
          {answer}
        </div>
      )}
    </div>
  );
}