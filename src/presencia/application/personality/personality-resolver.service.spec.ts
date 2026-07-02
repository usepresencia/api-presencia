import { describe, it, expect, vi } from 'vitest';
import { ConversationMode } from '@prisma/client';
import { PersonalityResolverService } from './personality-resolver.service';

function makeProfile(overrides: Record<string, unknown> = {}) {
    return {
        id: 'p1',
        mode: 'external',
        isDefault: true,
        isActive: true,
        name: 'Test',
        personaBackground: '',
        speakingStyle: '',
        principles: [],
        avoid: [],
        salesStrategy: null,
        tone: null,
        languages: ['pt-BR'],
        linguisticTraitsOpenings: [],
        linguisticTraitsFillers: [],
        linguisticTraitsEmpathyMarkers: [],
        linguisticTraitsClarificationTactics: [],
        intentModes: [],
        toneAdjustments: [],
        ...overrides,
    };
}

function makePrisma(profile: Record<string, unknown> | null) {
    return {
        assistantProfile: { findFirst: vi.fn().mockResolvedValue(profile) },
    } as unknown as import('@prisma/client').PrismaClient;
}

describe('PersonalityResolverService.getActiveProfile', () => {
    it('queries with mode=external by default', async () => {
        const prisma = makePrisma(makeProfile({ id: 'p1', mode: 'external' }));
        const svc = new PersonalityResolverService(prisma as any, {} as any);
        await svc.getActiveProfile('t1');
        const [call] = (prisma.assistantProfile.findFirst as ReturnType<typeof vi.fn>).mock.calls;
        expect(call[0].where.mode).toBe(ConversationMode.external);
    });

    it('queries with mode=internal when specified', async () => {
        const prisma = makePrisma(makeProfile({ id: 'p2', mode: 'internal' }));
        const svc = new PersonalityResolverService(prisma as any, {} as any);
        await svc.getActiveProfile('t1', ConversationMode.internal);
        const [call] = (prisma.assistantProfile.findFirst as ReturnType<typeof vi.fn>).mock.calls;
        expect(call[0].where.mode).toBe(ConversationMode.internal);
    });
});
