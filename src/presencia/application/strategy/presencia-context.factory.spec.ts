import { describe, it, expect } from 'vitest';
import { ConversationMode } from '@prisma/client';
import { PresenciaContextFactory } from './presencia-context.factory';
import type { IPresenciaStrategy } from './presencia-strategy.interface';

function makeStrategy(mode: ConversationMode): IPresenciaStrategy {
    return {
        getMode: () => mode,
        getToolDefinitions: () => [],
        buildSystemSegments: () => [],
    };
}

describe('PresenciaContextFactory', () => {
    it('returns external strategy for external mode', () => {
        const ext = makeStrategy(ConversationMode.external);
        const factory = new PresenciaContextFactory([ext]);
        expect(factory.create(ConversationMode.external)).toBe(ext);
    });

    it('returns internal strategy for internal mode', () => {
        const ext = makeStrategy(ConversationMode.external);
        const int = makeStrategy(ConversationMode.internal);
        const factory = new PresenciaContextFactory([ext, int]);
        expect(factory.create(ConversationMode.internal)).toBe(int);
    });

    it('falls back to external strategy for unknown mode', () => {
        const ext = makeStrategy(ConversationMode.external);
        const factory = new PresenciaContextFactory([ext]);
        expect(factory.create('unknown' as ConversationMode)).toBe(ext);
    });
});
