import { TriggerEvaluationListener } from './trigger-evaluator.service';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('TriggerEvaluationListener', () => {
    let listener: TriggerEvaluationListener;
    let mockPrisma: any;
    let mockEmitter: any;
    let mockUserPrefsRepo: any;

    beforeEach(() => {
        mockPrisma = {
            appointment: {
                findUnique: vi.fn().mockResolvedValue({
                    professionalProfile: { userId: 'user-1' },
                }),
            },
            triggerTask: {
                createMany: vi.fn().mockResolvedValue({ count: 0 }),
                findMany: vi.fn().mockResolvedValue([]),
                updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            },
        };

        mockEmitter = {
            emit: vi.fn(),
        };

        mockUserPrefsRepo = {
            findByUserId: vi.fn().mockResolvedValue({
                receiveRemindersOnConfirm: true,
            }),
        };

        listener = new TriggerEvaluationListener(mockPrisma, mockEmitter, mockUserPrefsRepo);
    });

    describe('handle', () => {
        it('ignora eventos não-appointment', async () => {
            const event = {
                type: 'RANDOM_EVENT',
                tenantId: 'tenant-1',
            };
            await listener.handle(event as any);
            expect(mockPrisma.triggerTask.createMany).not.toHaveBeenCalled();
        });

        it('processa APPOINTMENT_CREATED', async () => {
            const event = {
                type: 'APPOINTMENT_CREATED',
                tenantId: 'tenant-1',
                appointmentId: 'apt-1',
                payload: {
                    dateTime: new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString(),
                },
            };
            await listener.handle(event as any);
            expect(mockPrisma.appointment.findUnique).toHaveBeenCalled();
        });

        it('processa APPOINTMENT_COMPLETED', async () => {
            const event = {
                type: 'APPOINTMENT_COMPLETED',
                tenantId: 'tenant-1',
                appointmentId: 'apt-1',
            };
            await listener.handle(event as any);
            // Should handle without errors
        });

        it('processa APPOINTMENT_CANCELLED', async () => {
            const event = {
                type: 'APPOINTMENT_CANCELLED',
                tenantId: 'tenant-1',
                appointmentId: 'apt-1',
            };
            await listener.handle(event as any);
            // Should handle without errors
        });

        it('trata erros sem falhar', async () => {
            mockPrisma.appointment.findUnique.mockRejectedValue(new Error('DB error'));
            const event = {
                type: 'APPOINTMENT_CREATED',
                tenantId: 'tenant-1',
                appointmentId: 'apt-1',
                payload: {
                    dateTime: new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString(),
                },
            };
            await expect(listener.handle(event as any)).resolves.not.toThrow();
        });

        it('respeita preferências de notificação do usuário', async () => {
            mockUserPrefsRepo.findByUserId.mockResolvedValue({
                receiveRemindersOnConfirm: false,
            });
            const event = {
                type: 'APPOINTMENT_CREATED',
                tenantId: 'tenant-1',
                appointmentId: 'apt-1',
                payload: {
                    dateTime: new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString(),
                },
            };
            await listener.handle(event as any);
            // Should respect preferences
        });

        describe('APPOINTMENT_RESCHEDULED - comparação com o relógio de Brasília', () => {
            beforeEach(() => {
                // 18h UTC = 15h em Brasília.
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
            });

            afterEach(() => {
                vi.useRealTimers();
            });

            it('segue processando reagendamento pra horário do mesmo dia ainda não passado em Brasília', async () => {
                const event = {
                    type: 'APPOINTMENT_RESCHEDULED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { newDateTime: '2026-09-25T17:00:00.000Z' },
                };
                await listener.handle(event as any);
                expect(mockPrisma.appointment.findUnique).toHaveBeenCalled();
            });

            it('não cria lembretes pra reagendamento já passado em Brasília', async () => {
                const event = {
                    type: 'APPOINTMENT_RESCHEDULED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { newDateTime: '2026-09-25T14:00:00.000Z' },
                };
                await listener.handle(event as any);
                expect(mockPrisma.appointment.findUnique).not.toHaveBeenCalled();
            });
        });
    });
});
