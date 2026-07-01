import type { ConversationMode } from '@prisma/client';
import type { SystemSegment } from '../../domain/conversational-ai.provider';
import type { ToolDefinition } from '../../domain/tools.types';

export interface StrategyContext {
    tenantId: string;
    conversationId: string;
    professionalProfileId?: string | null;
    professionalName?: string | null;
}

export interface IPresenciaStrategy {
    /** Identifier used by PresenciaContextFactory to select this strategy. */
    getMode(): ConversationMode;
    /** Tool definitions passed to the LLM in JSON Schema format. */
    getToolDefinitions(): ToolDefinition[];
    /** System prompt segments specific to this mode. Empty array for external (handled by existing builder). */
    buildSystemSegments(ctx: StrategyContext): SystemSegment[];
}
