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
                updateMany: vi.fn().mockResolvedValue({ count: 1 }),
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
            const scheduledFor = new Date(Date.now() - 60 * 1000);
            mockPrisma.triggerTask.findMany.mockResolvedValue([
                {
                    id: 'task-1',
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    appointmentId: 'apt-1',
                    type: 'REMINDER_24H',
                    scheduledFor,
                    payload: {},
                    attempts: 0,
                    maxAttempts: 3,
                },
            ]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'cancelled' });

            await service.executePendingTriggers();

            expect(mockPrisma.triggerTask.updateMany).toHaveBeenCalledWith({
                where: { id: 'task-1', status: 'PENDING', scheduledFor },
                data: { status: 'RUNNING', attempts: { increment: 1 } },
            });
            expect(mockPrisma.triggerTask.updateMany).toHaveBeenCalledWith({
                where: { id: 'task-1', status: 'RUNNING', scheduledFor },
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
            const scheduledFor = new Date(Date.now() - 60 * 1000);
            mockPrisma.triggerTask.findMany.mockResolvedValue([
                {
                    id: 'task-2',
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    appointmentId: 'apt-1',
                    type: 'ACTIVE_CONFIRMATION',
                    scheduledFor,
                    payload: {},
                    attempts: 0,
                    maxAttempts: 3,
                },
            ]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'cancelled' });

            await service.executePendingTriggers();

            expect(mockPrisma.triggerTask.updateMany).toHaveBeenCalledWith({
                where: { id: 'task-2', status: 'RUNNING', scheduledFor },
                data: { status: 'SKIPPED' },
            });
            expect(mockOutbound.send).not.toHaveBeenCalled();
        });

        it('continua enviando normalmente quando o agendamento não foi cancelado (status pending)', async () => {
            const scheduledFor = new Date(Date.now() - 60 * 1000);
            mockPrisma.triggerTask.findMany.mockResolvedValue([
                {
                    id: 'task-3',
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    appointmentId: 'apt-1',
                    type: 'REMINDER_24H',
                    scheduledFor,
                    payload: {},
                    attempts: 0,
                    maxAttempts: 3,
                },
            ]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'pending' });

            await service.executePendingTriggers();

            expect(mockOutbound.send).toHaveBeenCalled();
            expect(mockPrisma.triggerTask.updateMany).toHaveBeenCalledWith({
                where: { id: 'task-3', status: 'RUNNING', scheduledFor },
                data: { status: 'DONE', executedAt: expect.any(Date) },
            });
        });
    });

    describe('claim atomico antes de qualquer envio', () => {
        it('nao envia quando o claim (updateMany PENDING -> RUNNING) nao atinge nenhuma linha (tarefa ja mudou de estado)', async () => {
            const scheduledFor = new Date(Date.now() - 60 * 1000);
            mockPrisma.triggerTask.findMany.mockResolvedValue([
                {
                    id: 'task-4',
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    appointmentId: 'apt-1',
                    type: 'REMINDER_24H',
                    scheduledFor,
                    payload: {},
                    attempts: 0,
                    maxAttempts: 3,
                },
            ]);
            mockPrisma.triggerTask.updateMany.mockResolvedValueOnce({ count: 0 });

            await service.executePendingTriggers();

            expect(mockPrisma.triggerTask.updateMany).toHaveBeenCalledWith({
                where: { id: 'task-4', status: 'PENDING', scheduledFor },
                data: { status: 'RUNNING', attempts: { increment: 1 } },
            });
            expect(mockPrisma.appointment.findUnique).not.toHaveBeenCalled();
            expect(mockOutbound.send).not.toHaveBeenCalled();
            expect(mockEmitter.emit).not.toHaveBeenCalled();
        });

        it('nao grava DONE por cima quando a tarefa foi reativada (remarcada) durante o envio', async () => {
            const scheduledFor = new Date(Date.now() - 60 * 1000);
            mockPrisma.triggerTask.findMany.mockResolvedValue([
                {
                    id: 'task-5',
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    appointmentId: 'apt-1',
                    type: 'REMINDER_24H',
                    scheduledFor,
                    payload: {},
                    attempts: 0,
                    maxAttempts: 3,
                },
            ]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'pending' });
            mockPrisma.triggerTask.updateMany.mockImplementation((args: any) => {
                if (args.data.status === 'DONE') return Promise.resolve({ count: 0 });
                return Promise.resolve({ count: 1 });
            });

            await service.executePendingTriggers();

            expect(mockOutbound.send).toHaveBeenCalled();
            expect(mockPrisma.triggerTask.updateMany).toHaveBeenCalledWith({
                where: { id: 'task-5', status: 'RUNNING', scheduledFor },
                data: { status: 'DONE', executedAt: expect.any(Date) },
            });
            expect(mockEmitter.emit).not.toHaveBeenCalledWith(
                expect.objectContaining({ type: 'TRIGGER_COMPLETED' }),
            );
        });
    });
});
