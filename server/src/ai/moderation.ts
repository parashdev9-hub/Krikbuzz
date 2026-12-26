import { generateGroundedText } from './client.js';

export interface ModerationResult {
  allowed: boolean;
  flagged: boolean;
  reason?: string;
  sanitizedText: string;
}

const SEVERE_PATTERNS: RegExp[] = [
  /\b(k+i+l+l+|m+u+r+d+e+r+|s+t+a+b+)\s+(you|him|her|them|u)\b/i,
  /\b(n+i+g+g+|f+a+g+g+|r+e+t+a+r+d+|c+h+u+t+i+y+a|b+h+o+s+d+i+k)\b/i,
  /\b(go\s+die|kill\s+yourself|kys)\b/i,
];

export async function moderateChatMessage(
  _userId: number,
  _matchId: string,
  text: string
): Promise<ModerationResult> {
  const trimmed = text.trim();

  // 1. Fast deterministic pre-filter
  if (SEVERE_PATTERNS.some((re) => re.test(trimmed))) {
    return {
      allowed: false,
      flagged: true,
      reason: 'Message blocked by moderation',
      sanitizedText: trimmed,
    };
  }

  // 2. LLM toxicity/abuse classifier with safe fallback
  const { text: verdict } = await generateGroundedText(
    {
      systemInstruction:
        'Classify the chat message for hate speech, slurs, harassment, threats, or severe abuse. Reply strictly with ALLOW or BLOCK.',
      prompt: trimmed,
      maxOutputTokens: 10,
      timeoutMs: 2000,
    },
    () => 'ALLOW'
  );

  if (verdict.toUpperCase().startsWith('BLOCK')) {
    return {
      allowed: false,
      flagged: true,
      reason: 'Message blocked by moderation',
      sanitizedText: trimmed,
    };
  }

  return {
    allowed: true,
    flagged: false,
    sanitizedText: trimmed,
  };
}