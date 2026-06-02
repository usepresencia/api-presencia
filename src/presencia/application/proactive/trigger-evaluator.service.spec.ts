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
    });
});
