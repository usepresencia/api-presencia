export type Intent =
    | 'booking'
    | 'cancel'
    | 'reschedule'
    | 'confirmation'
    | 'inquiry'
    | 'greeting'
    | 'farewell'
    | 'other';

export interface IntentDetectionInput {
    conversationId: string;
    lastUserMessage: string;
    recentMessages?: string[];
    pendingFlow?: string | null;
}

/**
 * Pluggable intent detection (AI-based or rule-based).
 * PresenciaService uses detected intent for toneAdjustmentsByIntent.
 */
export interface IIntentStrategy {
    /** @param input - conversationId, lastUserMessage, and optional conversation state context; @returns detected intent */
    detect(input: IntentDetectionInput): Promise<Intent>;
}
