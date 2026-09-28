import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TriggerExecutorService } from './trigger-executor.service';

describe('TriggerExecutorService', () => {
    let service: TriggerExecutorService;
    let mockPrisma: any;
    let mockEmitter: any;
    let mockOutbound: any;

    beforeEach(() => {
        mockPrisma = {
            triggerTask: {
                findMany: vi.fn().mockResolvedValue([]),
                update: vi.fn().mockResolvedValue({}),
            },
            appointment: {
                findUnique: vi.fn().mockResolvedValue(null),
            },
        };
        mockEmitter = { emit: vi.fn() };
        mockOutbound = { send: vi.fn().mockResolvedValue({ sent: true }) };

        service = new TriggerExecutorService(mockPrisma, mockEmitter, mockOutbound);
    });

    describe('checkShouldSkip - agendamento cancelado', () => {
        it('pula (SKIPPED) um REMINDER_24H cujo agendamento foi cancelado, sem tentar enviar', async () => {
            mockPrisma.triggerTask.findMany.mockResolvedValue([
                {
                    id: 'task-1',
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    appointmentId: 'apt-1',
                    type: 'REMINDER_24H',
                    scheduledFor: new Date(Date.now() - 60 * 1000),
                    payload: {},
                    attempts: 0,
                    maxAttempts: 3,
                },
            ]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'cancelled' });

            await service.executePendingTriggers();

            expect(mockPrisma.triggerTask.update).toHaveBeenCalledWith({
                where: { id: 'task-1' },
                data: { status: 'SKIPPED' },
            });
            expect(mockOutbound.send).not.toHaveBeenCalled();
            expect(mockEmitter.emit).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'TRIGGER_SKIPPED',
                    payload: expect.objectContaining({
                        triggerTaskId: 'task-1',
                        type: 'REMINDER_24H',
                        reason: 'already_cancelled',
                    }),
                }),
            );
        });

        it('pula (SKIPPED) uma ACTIVE_CONFIRMATION cujo agendamento foi cancelado', async () => {
            mockPrisma.triggerTask.findMany.mockResolvedValue([
                {
                    id: 'task-2',
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    appointmentId: 'apt-1',
                    type: 'ACTIVE_CONFIRMATION',
                    scheduledFor: new Date(Date.now() - 60 * 1000),
                    payload: {},
                    attempts: 0,
                    maxAttempts: 3,
                },
            ]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'cancelled' });

            await service.executePendingTriggers();

            expect(mockPrisma.triggerTask.update).toHaveBeenCalledWith({
                where: { id: 'task-2' },
                data: { status: 'SKIPPED' },
            });
            expect(mockOutbound.send).not.toHaveBeenCalled();
        });

        it('continua enviando normalmente quando o agendamento não foi cancelado (status pending)', async () => {
            mockPrisma.triggerTask.findMany.mockResolvedValue([
                {
                    id: 'task-3',
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    appointmentId: 'apt-1',
                    type: 'REMINDER_24H',
                    scheduledFor: new Date(Date.now() - 60 * 1000),
                    payload: {},
                    attempts: 0,
                    maxAttempts: 3,
                },
            ]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'pending' });

            await service.executePendingTriggers();

            expect(mockOutbound.send).toHaveBeenCalled();
            expect(mockPrisma.triggerTask.update).toHaveBeenCalledWith({
                where: { id: 'task-3' },
                data: { status: 'DONE', executedAt: expect.any(Date) },
            });
        });
    });
});
