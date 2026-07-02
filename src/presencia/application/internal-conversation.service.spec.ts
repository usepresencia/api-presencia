import { describe, it, expect, vi } from 'vitest';
import { ConversationMode } from '@prisma/client';
import { InternalConversationService } from './internal-conversation.service';

function makePrisma(prof: { id: string; tenantId: string } | null) {
    return {
        professionalProfile: {
            findFirst: vi.fn().mockResolvedValue(prof),
        },
        conversation: {
            upsert: vi
                .fn()
                .mockResolvedValue({ id: 'conv-internal', mode: ConversationMode.internal }),
        },
    } as unknown as import('@prisma/client').PrismaClient;
}

describe('InternalConversationService.findProfessionalByPhone', () => {
    it('returns professional when phoneE164 matches', async () => {
        const prof = { id: 'prof-1', tenantId: 'tenant-1' };
        const svc = new InternalConversationService(makePrisma(prof) as any);
        expect(await svc.findProfessionalByPhone('tenant-1', '+5511999990001')).toEqual(prof);
    });

    it('returns null when no match', async () => {
        const svc = new InternalConversationService(makePrisma(null) as any);
        expect(await svc.findProfessionalByPhone('tenant-1', '+5511000000000')).toBeNull();
    });
});

describe('InternalConversationService.upsertInternalConversation', () => {
    it('calls upsert with mode=internal and professionalProfileId', async () => {
        const prof = { id: 'prof-1', tenantId: 'tenant-1' };
        const prisma = makePrisma(prof);
        const svc = new InternalConversationService(prisma as any);
        await svc.upsertInternalConversation('tenant-1', 'prof-1', '+5511999990001');
        expect(prisma.conversation.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({
                    mode: ConversationMode.internal,
                    professionalProfileId: 'prof-1',
                }),
            }),
        );
    });
});
