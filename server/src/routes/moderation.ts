export interface ModerationResult {
    allowed: boolean;
    reason?: string;
    sanitizedText: string;
  }
  
  /**
   * Clean extensibility hook for Step 2 AI Moderation (e.g., Gemini toxicity / spam filter).
   */
  export async function moderateChatMessage(
    _userId: number,
    _matchId: string,
    text: string
  ): Promise<ModerationResult> {
    const trimmed = text.trim();
    return {
      allowed: true,
      sanitizedText: trimmed,
    };
  }