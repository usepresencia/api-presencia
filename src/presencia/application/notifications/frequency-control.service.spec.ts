import { FrequencyControlService } from './frequency-control.service';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('FrequencyControlService', () => {
    let service: FrequencyControlService;
    let mockPrisma: any;

    beforeEach(() => {
        mockPrisma = {
            notificationDelivery: {
                count: vi.fn().mockResolvedValue(0),
            },
        };

        service = new FrequencyControlService(mockPrisma);
    });

    describe('canSend', () => {
        it('retorna true quando sem restrições', async () => {
            const result = await service.canSend({
                tenantId: 'tenant-1',
                contactId: 'contact-1',
            });
            expect(result).toBe(true);
        });

        it('bloqueia por cooldown quando há notificação recente', async () => {
            mockPrisma.notificationDelivery.count
                .mockResolvedValueOnce(1) // cooldown
                .mockResolvedValueOnce(0); // daily

            const result = await service.canSend({
                tenantId: 'tenant-1',
                contactId: 'contact-1',
                cooldownGroup: 'reminder_24h',
                cooldownMinutes: 60,
            });
            expect(result).toBe(false);
        });

        it('bloqueia quando atinge máximo diário', async () => {
            mockPrisma.notificationDelivery.count.mockResolvedValueOnce(5); // daily max

            const result = await service.canSend({
                tenantId: 'tenant-1',
                contactId: 'contact-1',
                maxPerDay: 5,
            });
            expect(result).toBe(false);
        });

        it('usa defaults quando não informados', async () => {
            await service.canSend({
                tenantId: 'tenant-1',
                contactId: 'contact-1',
            });
            expect(mockPrisma.notificationDelivery.count).toHaveBeenCalled();
        });

        it('verifica cooldown antes de limite diário', async () => {
            mockPrisma.notificationDelivery.count.mockResolvedValue(1);
            const result = await service.canSend({
                tenantId: 'tenant-1',
                contactId: 'contact-1',
                cooldownGroup: 'group-1',
                cooldownMinutes: 30,
                maxPerDay: 10,
            });
            expect(result).toBe(false);
        });
    });
});
