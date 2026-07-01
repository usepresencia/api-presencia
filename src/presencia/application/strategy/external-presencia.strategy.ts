import { Injectable, Inject } from '@nestjs/common';
import { ConversationMode } from '@prisma/client';
import type { IPresenciaStrategy, StrategyContext } from './presencia-strategy.interface';
import type { SystemSegment } from '../../domain/conversational-ai.provider';
import type { ToolDefinition } from '../../domain/tools.types';

export const EXTERNAL_TOOL_DEFINITIONS_TOKEN = 'PRESENCIA_TOOL_DEFINITIONS';

@Injectable()
export class ExternalPresenciaStrategy implements IPresenciaStrategy {
    constructor(
        @Inject(EXTERNAL_TOOL_DEFINITIONS_TOKEN)
        private readonly toolDefinitions: ToolDefinition[],
    ) {}

    getMode(): ConversationMode {
        return ConversationMode.external;
    }

    getToolDefinitions(): ToolDefinition[] {
        return this.toolDefinitions;
    }

    buildSystemSegments(_ctx: StrategyContext): SystemSegment[] {
        // External prompt is built by PresenciaService via the existing
        // PresenciaPromptBuilderService pipeline. Strategy returns empty here.
        return [];
    }
}
