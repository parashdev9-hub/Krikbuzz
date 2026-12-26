import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';

export interface GenerateTextOptions {
  systemInstruction: string;
  prompt: string;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`AI call timed out after ${ms}ms`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function callGemini(opts: GenerateTextOptions): Promise<string | null> {
  if (!config.GEMINI_API_KEY) return null;
  const ai = new GoogleGenAI({ apiKey: config.GEMINI_API_KEY });
  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: opts.prompt,
    config: {
      systemInstruction: opts.systemInstruction,
      maxOutputTokens: opts.maxOutputTokens ?? 256,
      temperature: 0.2,
    },
  });
  return response.text?.trim() || null;
}

async function callOpenAI(opts: GenerateTextOptions): Promise<string | null> {
  if (!config.OPENAI_API_KEY) return null;
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.2,
      max_tokens: opts.maxOutputTokens ?? 256,
      messages: [
        { role: 'system', content: opts.systemInstruction },
        { role: 'user', content: opts.prompt },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content?.trim() || null;
}

export async function generateGroundedText(
  opts: GenerateTextOptions,
  fallback: () => string
): Promise<{ text: string; source: 'gemini' | 'openai' | 'fallback' }> {
  const timeoutMs = opts.timeoutMs ?? config.AI_TIMEOUT_MS;
  try {
    if (config.GEMINI_API_KEY) {
      const text = await withTimeout(callGemini(opts), timeoutMs);
      if (text) return { text, source: 'gemini' };
    }
    if (config.OPENAI_API_KEY) {
      const text = await withTimeout(callOpenAI(opts), timeoutMs);
      if (text) return { text, source: 'openai' };
    }
  } catch (err) {
    console.warn('[AI] Falling back deterministically:', (err as Error).message);
  }
  return { text: fallback(), source: 'fallback' };
}