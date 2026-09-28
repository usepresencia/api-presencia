import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OutboundOrchestratorService } from './outbound-orchestrator.service';

describe('OutboundOrchestratorService', () => {
    let service: OutboundOrchestratorService;
    let mockPrisma: any;
    let mockChannelRegistry: any;
    let mockMessageRepo: any;
    let mockEmitter: any;
    let mockNotificationDelivery: any;
    let mockTemplateResolver: any;

    beforeEach(() => {
        mockPrisma = {
            contact: {
                findUnique: vi.fn().mockResolvedValue({
                    id: 'contact-1',
                    name: 'Cliente',
                    phoneE164: '+5511999999999',
                    isBlocked: false,
                }),
                update: vi.fn().mockResolvedValue({}),
            },
            appointment: {
                findUnique: vi.fn().mockResolvedValue({
                    dateTime: new Date('2026-09-29T15:00:00.000Z'),
                    service: { name: 'Corte' },
                }),
            },
            conversation: {
                findUnique: vi.fn().mockResolvedValue({ id: 'conv-1', contactId: 'contact-1' }),
                update: vi.fn(),
                create: vi.fn(),
            },
        };
        mockChannelRegistry = { get: vi.fn().mockReturnValue(null) };
        mockMessageRepo = { create: vi.fn().mockResolvedValue({}) };
        mockEmitter = { emit: vi.fn() };
        mockNotificationDelivery = { createAndSend: vi.fn().mockResolvedValue({ id: 'notif-1' }) };
        mockTemplateResolver = { resolve: vi.fn().mockReturnValue('mensagem') };

        service = new OutboundOrchestratorService(
            mockPrisma,
            mockChannelRegistry,
            {} as never,
            mockMessageRepo,
            mockEmitter,
            mockNotificationDelivery,
            mockTemplateResolver,
        );
    });

    describe('data e hora do lembrete independem do fuso do servidor', () => {
        it('formata a hora do agendamento (relógio de parede de Brasília) independente do TZ do processo', async () => {
            const originalTz = process.env.TZ;
            process.env.TZ = 'America/Sao_Paulo';

            try {
                await service.send({
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    triggerType: 'REMINDER_24H',
                    appointmentId: 'apt-1',
                });
            } finally {
                if (originalTz === undefined) {
                    delete process.env.TZ;
                } else {
                    process.env.TZ = originalTz;
                }
            }

            expect(mockTemplateResolver.resolve).toHaveBeenCalledWith(
                expect.objectContaining({ time: '15:00' }),
            );
        });

        it('formata data e hora perto da virada do dia sem deslocar pro dia anterior por causa do TZ do processo', async () => {
            const originalTz = process.env.TZ;
            process.env.TZ = 'America/Sao_Paulo';

            mockPrisma.appointment.findUnique.mockResolvedValue({
                dateTime: new Date('2026-09-29T00:30:00.000Z'),
                service: { name: 'Corte' },
            });

            try {
                await service.send({
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    triggerType: 'REMINDER_24H',
                    appointmentId: 'apt-1',
                });
            } finally {
                if (originalTz === undefined) {
                    delete process.env.TZ;
                } else {
                    process.env.TZ = originalTz;
                }
            }

            expect(mockTemplateResolver.resolve).toHaveBeenCalledWith(
                expect.objectContaining({ date: '29/09', time: '00:30' }),
            );
        });
    });
});
