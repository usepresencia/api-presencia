import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConversationMode } from '@prisma/client';
import { AssistantProfileService } from './assistant-profile.service';

function makePrisma() {
    const created: any[] = [];
    return {
        assistantProfile: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockImplementation(({ data }: { data: any }) => {
                created.push(data);
                return Promise.resolve({ ...data, id: data.id });
            }),
            findUniqueOrThrow: vi
                .fn()
                .mockImplementation(({ where }: { where: { id: string } }) => {
                    const row = created.find(c => c.id === where.id);
                    return Promise.resolve({
                        ...row,
                        intentModes: [],
                        toneAdjustments: [],
                    });
                }),
        },
        assistantProfileIntentMode: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
        assistantProfileToneAdjustment: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
        _created: created,
    } as any;
}

describe('AssistantProfileService.updateDefaultProfile — fallback de criação', () => {
    beforeEach(() => vi.clearAllMocks());

    it('cria o perfil default com mode=internal quando chamado para o modo internal', async () => {
        const prisma = makePrisma();
        const service = new AssistantProfileService(prisma);

        await service.updateDefaultProfile(
            'tenant1',
            { name: 'Secretária' },
            ConversationMode.internal,
        );

        expect(prisma._created).toHaveLength(1);
        expect(prisma._created[0].mode).toBe(ConversationMode.internal);
    });

    it('usa ids diferentes para o default de cada modo (sem colisão de id primário)', async () => {
        const prisma = makePrisma();
        const service = new AssistantProfileService(prisma);

        await service.updateDefaultProfile(
            'tenant1',
            { name: 'Secretária' },
            ConversationMode.internal,
        );
        await service.updateDefaultProfile(
            'tenant1',
            { name: 'Presencia' },
            ConversationMode.external,
        );

        expect(prisma._created).toHaveLength(2);
        expect(prisma._created[0].id).not.toBe(prisma._created[1].id);
    });
});
