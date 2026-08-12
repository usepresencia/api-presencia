import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WhatsAppWindowService } from './whatsapp-window.service';

function buildService(overrides: {
    connection?: { provider: string } | null;
    contact?: { lastInboundAt: Date | null } | null;
}) {
    const prisma = {
        contact: {
            findUnique: vi.fn().mockResolvedValue(overrides.contact ?? null),
        },
    };
    const connectionRepo = {
        findDefaultByTenantId: vi.fn().mockResolvedValue(overrides.connection ?? null),
    };
    const service = new WhatsAppWindowService(prisma as any, connectionRepo as any);
    return { service, prisma, connectionRepo };
}

describe('WhatsAppWindowService.isWindowOpen', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-08-10T15:00:00.000Z'));
    });

    it('returns false when tenant has no default WhatsApp connection', async () => {
        const { service } = buildService({ connection: null });
        expect(await service.isWindowOpen('tenant-1', '+5545999998888')).toBe(false);
    });

    it('returns false when connection provider is not meta_cloud', async () => {
        const { service } = buildService({ connection: { provider: 'evolution_api' } });
        expect(await service.isWindowOpen('tenant-1', '+5545999998888')).toBe(false);
    });

    it('returns false when no contact record exists for the phone', async () => {
        const { service } = buildService({ connection: { provider: 'meta_cloud' }, contact: null });
        expect(await service.isWindowOpen('tenant-1', '+5545999998888')).toBe(false);
    });

    it('returns false when contact has never sent an inbound message', async () => {
        const { service } = buildService({
            connection: { provider: 'meta_cloud' },
            contact: { lastInboundAt: null },
        });
        expect(await service.isWindowOpen('tenant-1', '+5545999998888')).toBe(false);
    });

    it('returns true when last inbound message was within 24h', async () => {
        const { service } = buildService({
            connection: { provider: 'meta_cloud' },
            contact: { lastInboundAt: new Date('2026-08-10T10:00:00.000Z') }, // 5h atrás
        });
        expect(await service.isWindowOpen('tenant-1', '+5545999998888')).toBe(true);
    });

    it('returns false when last inbound message was more than 24h ago', async () => {
        const { service } = buildService({
            connection: { provider: 'meta_cloud' },
            contact: { lastInboundAt: new Date('2026-08-04T15:09:58.000Z') }, // 6 dias atrás
        });
        expect(await service.isWindowOpen('tenant-1', '+5545999998888')).toBe(false);
    });

    it('normalizes the phone before querying Contact', async () => {
        const { service, prisma } = buildService({
            connection: { provider: 'meta_cloud' },
            contact: { lastInboundAt: new Date('2026-08-10T10:00:00.000Z') },
        });
        await service.isWindowOpen('tenant-1', '5545999998888'); // sem +
        expect(prisma.contact.findUnique).toHaveBeenCalledWith({
            where: {
                tenantId_phoneE164: { tenantId: 'tenant-1', phoneE164: '+5545999998888' },
            },
            select: { lastInboundAt: true },
        });
    });
});
