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

    describe('falhas e gravacoes condicionais', () => {
        function task(overrides: Record<string, unknown> = {}): Record<string, unknown> {
            return {
                id: 'task-9',
                tenantId: 'tenant-1',
                contactId: 'contact-1',
                appointmentId: 'apt-1',
                type: 'REMINDER_24H',
                scheduledFor: new Date(Date.now() - 60 * 1000),
                payload: {},
                attempts: 0,
                maxAttempts: 3,
                ...overrides,
            };
        }

        function warnSpy(): ReturnType<typeof vi.spyOn> {
            return vi
                .spyOn((service as unknown as { logger: { warn: () => void } }).logger, 'warn')
                .mockImplementation(() => undefined);
        }

        beforeEach(() => {
            vi.spyOn(
                (service as unknown as { logger: { error: () => void } }).logger,
                'error',
            ).mockImplementation(() => undefined);
        });

        it('falha ao ler o agendamento devolve a tarefa a PENDING e segue com o lote', async () => {
            const first = task({ id: 'task-a' });
            const second = task({ id: 'task-b', appointmentId: 'apt-2' });
            mockPrisma.triggerTask.findMany.mockResolvedValue([first, second]);
            mockPrisma.appointment.findUnique
                .mockRejectedValueOnce(new Error('db down'))
                .mockResolvedValueOnce({ status: 'pending' });

            await service.executePendingTriggers();

            expect(mockPrisma.triggerTask.updateMany).toHaveBeenCalledWith({
                where: { id: 'task-a', status: 'RUNNING', scheduledFor: first.scheduledFor },
                data: { status: 'PENDING', lastError: expect.any(String) },
            });
            expect(mockOutbound.send).toHaveBeenCalledTimes(1);
            expect(mockOutbound.send).toHaveBeenCalledWith(
                expect.objectContaining({ triggerTaskId: 'task-b' }),
            );
            expect(mockPrisma.triggerTask.updateMany).toHaveBeenCalledWith({
                where: { id: 'task-b', status: 'RUNNING', scheduledFor: second.scheduledFor },
                data: { status: 'DONE', executedAt: expect.any(Date) },
            });
        });

        it('falha no envio com tentativas restantes volta a PENDING de forma condicional', async () => {
            const t = task({ attempts: 1, maxAttempts: 3 });
            mockPrisma.triggerTask.findMany.mockResolvedValue([t]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'pending' });
            mockOutbound.send.mockRejectedValue(new Error('boom'));

            await service.executePendingTriggers();

            expect(mockPrisma.triggerTask.updateMany).toHaveBeenLastCalledWith({
                where: { id: 'task-9', status: 'RUNNING', scheduledFor: t.scheduledFor },
                data: { status: 'PENDING', lastError: expect.any(String) },
            });
            expect(mockEmitter.emit).not.toHaveBeenCalled();
        });

        it('falha no envio sem tentativas restantes marca FAILED e emite TRIGGER_FAILED', async () => {
            const t = task({ attempts: 2, maxAttempts: 3 });
            mockPrisma.triggerTask.findMany.mockResolvedValue([t]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'pending' });
            mockOutbound.send.mockRejectedValue(new Error('boom'));

            await service.executePendingTriggers();

            expect(mockPrisma.triggerTask.updateMany).toHaveBeenLastCalledWith({
                where: { id: 'task-9', status: 'RUNNING', scheduledFor: t.scheduledFor },
                data: { status: 'FAILED', lastError: expect.any(String) },
            });
            expect(mockEmitter.emit).toHaveBeenCalledWith(
                expect.objectContaining({ type: 'TRIGGER_FAILED' }),
            );
        });

        it('EXPIRED com count 0 nao emite evento', async () => {
            const t = task({ scheduledFor: new Date(Date.now() - 60 * 60 * 1000) });
            mockPrisma.triggerTask.findMany.mockResolvedValue([t]);
            mockPrisma.triggerTask.updateMany.mockResolvedValue({ count: 0 });

            await service.executePendingTriggers();

            expect(mockPrisma.triggerTask.updateMany).toHaveBeenCalledWith({
                where: { id: 'task-9', status: 'PENDING', scheduledFor: t.scheduledFor },
                data: { status: 'EXPIRED' },
            });
            expect(mockEmitter.emit).not.toHaveBeenCalled();
            expect(mockOutbound.send).not.toHaveBeenCalled();
        });

        it('loga quando o envio foi feito mas a gravacao de DONE perdeu a condicao', async () => {
            const warn = warnSpy();
            mockPrisma.triggerTask.findMany.mockResolvedValue([task()]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'pending' });
            mockPrisma.triggerTask.updateMany.mockImplementation((args: any) =>
                Promise.resolve({ count: args.data.status === 'DONE' ? 0 : 1 }),
            );

            await service.executePendingTriggers();

            expect(warn).toHaveBeenCalledWith(expect.stringContaining('task-9'));
        });

        it('loga quando a gravacao de SUPPRESSED perdeu a condicao', async () => {
            const warn = warnSpy();
            mockPrisma.triggerTask.findMany.mockResolvedValue([task()]);
            mockPrisma.appointment.findUnique.mockResolvedValue({ status: 'pending' });
            mockOutbound.send.mockResolvedValue({ sent: false, reason: 'contact_unavailable' });
            mockPrisma.triggerTask.updateMany.mockImplementation((args: any) =>
                Promise.resolve({ count: args.data.status === 'SUPPRESSED' ? 0 : 1 }),
            );

            await service.executePendingTriggers();

            expect(warn).toHaveBeenCalledWith(expect.stringContaining('task-9'));
            expect(mockEmitter.emit).not.toHaveBeenCalled();
        });
    });
});
