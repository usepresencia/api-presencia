import { Injectable, Inject } from '@nestjs/common';
import { ConversationMode } from '@prisma/client';
import type { IPresenciaStrategy, StrategyContext } from './presencia-strategy.interface';
import type { SystemSegment } from '../../domain/conversational-ai.provider';

export const EXTERNAL_TOOL_DEFINITIONS_TOKEN = 'PRESENCIA_TOOL_DEFINITIONS';

@Injectable()
export class ExternalPresenciaStrategy implements IPresenciaStrategy {
    constructor(
        @Inject(EXTERNAL_TOOL_DEFINITIONS_TOKEN)
        private readonly toolDefinitions: object[],
    ) {}

    getMode(): ConversationMode {
        return ConversationMode.external;
    }

    getToolDefinitions(): object[] {
        return this.toolDefinitions;
    }

    buildSystemSegments(_ctx: StrategyContext): SystemSegment[] {
        // External prompt is built by PresenciaService via the existing
        // PresenciaPromptBuilderService pipeline. Strategy returns empty here.
        return [];
    }
}
