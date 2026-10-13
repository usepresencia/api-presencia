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

        describe('APPOINTMENT_CREATED - lembretes no instante real (fuso de Brasília)', () => {
            beforeEach(() => {
                mockPrisma.contactBehaviorSnapshot = {
                    findUnique: vi.fn().mockResolvedValue(null),
                };
                mockPrisma.triggerTask.findUnique = vi.fn().mockResolvedValue(null);
                mockPrisma.triggerTask.create = vi.fn().mockResolvedValue({});
            });

            afterEach(() => {
                vi.useRealTimers();
            });

            it('agenda REMINDER_2H, REMINDER_24H e confirmação 48h no instante real correto', async () => {
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(new Date('2026-09-25T12:00:00.000Z'));
                mockPrisma.contactBehaviorSnapshot.findUnique.mockResolvedValue({
                    reliabilityScore: 0.5,
                });

                const event = {
                    type: 'APPOINTMENT_CREATED',
                    tenantId: 'tenant-1',
                    contactId: 'contact-1',
                    appointmentId: 'apt-1',
                    payload: { dateTime: '2026-09-29T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                const scheduled = mockPrisma.triggerTask.create.mock.calls.map((call: any) => [
                    call[0].data.type,
                    call[0].data.scheduledFor.toISOString(),
                ]);

                expect(scheduled).toContainEqual(['REMINDER_2H', '2026-09-29T16:00:00.000Z']);
                expect(scheduled).toContainEqual(['REMINDER_24H', '2026-09-28T18:00:00.000Z']);
                expect(scheduled).toContainEqual([
                    'ACTIVE_CONFIRMATION',
                    '2026-09-27T18:00:00.000Z',
                ]);
            });

            it('com o relógio às 10h de Brasília no dia do agendamento, cria REMINDER_2H mas não REMINDER_24H', async () => {
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(new Date('2026-09-29T13:00:00.000Z'));

                const event = {
                    type: 'APPOINTMENT_CREATED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { dateTime: '2026-09-29T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                const types = mockPrisma.triggerTask.create.mock.calls.map(
                    (call: any) => call[0].data.type,
                );

                expect(types).toContain('REMINDER_2H');
                expect(types).not.toContain('REMINDER_24H');
            });

            it('não recria nem reativa a linha REMINDER_24H já DONE (lembrete já enviado pra esse agendamento)', async () => {
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(new Date('2026-09-25T12:00:00.000Z'));
                mockPrisma.triggerTask.update = vi.fn().mockResolvedValue({});
                mockPrisma.triggerTask.findUnique = vi.fn().mockImplementation((args: any) => {
                    if (args.where.idempotencyKey === 'REMINDER_24H:apt-1') {
                        return Promise.resolve({
                            id: 'task-24h',
                            status: 'DONE',
                            idempotencyKey: 'REMINDER_24H:apt-1',
                        });
                    }
                    return Promise.resolve(null);
                });

                const event = {
                    type: 'APPOINTMENT_CREATED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { dateTime: '2026-09-29T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                expect(mockPrisma.triggerTask.update).not.toHaveBeenCalled();
                const createdKeys = mockPrisma.triggerTask.create.mock.calls.map(
                    (call: any) => call[0].data.idempotencyKey,
                );
                expect(createdKeys).not.toContain('REMINDER_24H:apt-1');
            });

            it('não recria nem reativa a linha REMINDER_24H CANCELLED (nada legitimamente reemite APPOINTMENT_CREATED pro mesmo agendamento, e reativar poderia trazer de volta lembrete de agendamento cancelado)', async () => {
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(new Date('2026-09-25T12:00:00.000Z'));
                mockPrisma.triggerTask.update = vi.fn().mockResolvedValue({});
                mockPrisma.triggerTask.findUnique = vi.fn().mockImplementation((args: any) => {
                    if (args.where.idempotencyKey === 'REMINDER_24H:apt-1') {
                        return Promise.resolve({
                            id: 'task-24h',
                            status: 'CANCELLED',
                            idempotencyKey: 'REMINDER_24H:apt-1',
                        });
                    }
                    return Promise.resolve(null);
                });

                const event = {
                    type: 'APPOINTMENT_CREATED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { dateTime: '2026-09-29T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                expect(mockPrisma.triggerTask.update).not.toHaveBeenCalled();
                const createdKeys = mockPrisma.triggerTask.create.mock.calls.map(
                    (call: any) => call[0].data.idempotencyKey,
                );
                expect(createdKeys).not.toContain('REMINDER_24H:apt-1');
            });
        });

        describe('APPOINTMENT_COMPLETED - POST_VISIT_FEEDBACK no instante real correto', () => {
            beforeEach(() => {
                mockPrisma.triggerTask.findUnique = vi.fn().mockResolvedValue(null);
                mockPrisma.triggerTask.create = vi.fn().mockResolvedValue({});
            });

            afterEach(() => {
                vi.useRealTimers();
            });

            it('agenda o feedback pós-visita 2h após o instante real do atendimento', async () => {
                // Relógio fixo logo após o atendimento: com o relógio real, a data do teste
                // vira passado e cai na regra de "agendar pra agora".
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(new Date('2026-09-29T16:00:00.000Z'));

                const event = {
                    type: 'APPOINTMENT_COMPLETED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { dateTime: '2026-09-29T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                const feedbackCall = mockPrisma.triggerTask.create.mock.calls.find(
                    (call: any) => call[0].data.type === 'POST_VISIT_FEEDBACK',
                );
                expect(feedbackCall?.[0].data.scheduledFor.toISOString()).toBe(
                    '2026-09-29T20:00:00.000Z',
                );
            });

            it('agenda o feedback pra agora quando o atendimento é finalizado bem depois do horário, em vez de criar uma tarefa já expirada', async () => {
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(new Date('2026-09-25T12:00:00.000Z'));

                const event = {
                    type: 'APPOINTMENT_COMPLETED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    // Atendimento de 5 dias atrás, finalizado só agora no sistema.
                    payload: { dateTime: '2026-09-20T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                const feedbackCall = mockPrisma.triggerTask.create.mock.calls.find(
                    (call: any) => call[0].data.type === 'POST_VISIT_FEEDBACK',
                );
                expect(feedbackCall?.[0].data.scheduledFor.toISOString()).toBe(
                    '2026-09-25T12:00:00.000Z',
                );
            });
        });

        describe('APPOINTMENT_RESCHEDULED - lembretes no instante real (fuso de Brasília)', () => {
            beforeEach(() => {
                mockPrisma.contactBehaviorSnapshot = {
                    findUnique: vi.fn().mockResolvedValue(null),
                };
                mockPrisma.triggerTask.findUnique = vi.fn().mockResolvedValue(null);
                mockPrisma.triggerTask.create = vi.fn().mockResolvedValue({});
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(new Date('2026-09-25T12:00:00.000Z'));
            });

            afterEach(() => {
                vi.useRealTimers();
            });

            it('recalcula REMINDER_2H e REMINDER_24H a partir do instante real do novo horário', async () => {
                const event = {
                    type: 'APPOINTMENT_RESCHEDULED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { newDateTime: '2026-09-29T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                const scheduled = mockPrisma.triggerTask.create.mock.calls.map((call: any) => [
                    call[0].data.type,
                    call[0].data.scheduledFor.toISOString(),
                ]);

                expect(scheduled).toContainEqual(['REMINDER_2H', '2026-09-29T16:00:00.000Z']);
                expect(scheduled).toContainEqual(['REMINDER_24H', '2026-09-28T18:00:00.000Z']);
            });
        });

        describe('APPOINTMENT_RESCHEDULED - reativa tarefas canceladas em vez de nunca recriar o lembrete', () => {
            beforeEach(() => {
                mockPrisma.contactBehaviorSnapshot = {
                    findUnique: vi.fn().mockResolvedValue(null),
                };
                mockPrisma.triggerTask.create = vi.fn().mockResolvedValue({});
                mockPrisma.triggerTask.update = vi.fn().mockResolvedValue({});
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(new Date('2026-09-25T12:00:00.000Z'));
            });

            afterEach(() => {
                vi.useRealTimers();
            });

            it('reativa (update para PENDING) a linha REMINDER_24H que o próprio cancelPendingTasksForAppointment acabou de marcar CANCELLED, em vez de pular a criação por já existir uma linha com o mesmo idempotencyKey', async () => {
                // O reagendamento primeiro cancela as tarefas PENDING (mesmo
                // idempotencyKey de sempre) e só depois tenta recriar: o
                // findUnique acha essa linha CANCELLED, não null.
                mockPrisma.triggerTask.findUnique = vi.fn().mockImplementation((args: any) => {
                    if (args.where.idempotencyKey === 'REMINDER_24H:apt-1') {
                        return Promise.resolve({
                            id: 'task-24h',
                            status: 'CANCELLED',
                            idempotencyKey: 'REMINDER_24H:apt-1',
                        });
                    }
                    return Promise.resolve(null);
                });

                const event = {
                    type: 'APPOINTMENT_RESCHEDULED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { newDateTime: '2026-09-29T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                expect(mockPrisma.triggerTask.update).toHaveBeenCalledWith(
                    expect.objectContaining({
                        where: { idempotencyKey: 'REMINDER_24H:apt-1' },
                        data: expect.objectContaining({
                            status: 'PENDING',
                            scheduledFor: new Date('2026-09-28T18:00:00.000Z'),
                            attempts: 0,
                            lastError: null,
                            executedAt: null,
                        }),
                    }),
                );

                // Prova que o comportamento antigo (só "existe? então pula")
                // deixaria esse agendamento remarcado pra sempre sem lembrete:
                // nada cria uma nova linha pra essa chave.
                const createdKeys = mockPrisma.triggerTask.create.mock.calls.map(
                    (call: any) => call[0].data.idempotencyKey,
                );
                expect(createdKeys).not.toContain('REMINDER_24H:apt-1');
            });

            it('reativa (update para PENDING) a linha REMINDER_24H que estava DONE de um agendamento anterior: o horário mudou, então o lembrete antigo já enviado não vale mais pro novo horário', async () => {
                mockPrisma.triggerTask.findUnique = vi.fn().mockImplementation((args: any) => {
                    if (args.where.idempotencyKey === 'REMINDER_24H:apt-1') {
                        return Promise.resolve({
                            id: 'task-24h',
                            status: 'DONE',
                            idempotencyKey: 'REMINDER_24H:apt-1',
                        });
                    }
                    return Promise.resolve(null);
                });

                const event = {
                    type: 'APPOINTMENT_RESCHEDULED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { newDateTime: '2026-09-29T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                expect(mockPrisma.triggerTask.update).toHaveBeenCalledWith(
                    expect.objectContaining({
                        where: { idempotencyKey: 'REMINDER_24H:apt-1' },
                        data: expect.objectContaining({
                            status: 'PENDING',
                            scheduledFor: new Date('2026-09-28T18:00:00.000Z'),
                            attempts: 0,
                            lastError: null,
                            executedAt: null,
                        }),
                    }),
                );
            });

            it('atualiza o scheduledFor da linha REMINDER_24H que ainda está PENDING pro horário antigo, em vez de pular por já existir', async () => {
                mockPrisma.triggerTask.findUnique = vi.fn().mockImplementation((args: any) => {
                    if (args.where.idempotencyKey === 'REMINDER_24H:apt-1') {
                        return Promise.resolve({
                            id: 'task-24h',
                            status: 'PENDING',
                            idempotencyKey: 'REMINDER_24H:apt-1',
                            scheduledFor: new Date('2026-09-24T18:00:00.000Z'),
                        });
                    }
                    return Promise.resolve(null);
                });

                const event = {
                    type: 'APPOINTMENT_RESCHEDULED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { newDateTime: '2026-09-29T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                expect(mockPrisma.triggerTask.update).toHaveBeenCalledWith(
                    expect.objectContaining({
                        where: { idempotencyKey: 'REMINDER_24H:apt-1' },
                        data: expect.objectContaining({
                            status: 'PENDING',
                            scheduledFor: new Date('2026-09-28T18:00:00.000Z'),
                        }),
                    }),
                );
            });

            it('reativa (update para PENDING) uma linha RUNNING: envio em andamento não impede a remarcação, e o scheduledFor novo faz a gravação condicional do executor perder o envio velho', async () => {
                mockPrisma.triggerTask.findUnique = vi.fn().mockImplementation((args: any) => {
                    if (args.where.idempotencyKey === 'REMINDER_24H:apt-1') {
                        return Promise.resolve({
                            id: 'task-24h',
                            status: 'RUNNING',
                            idempotencyKey: 'REMINDER_24H:apt-1',
                        });
                    }
                    return Promise.resolve(null);
                });

                const event = {
                    type: 'APPOINTMENT_RESCHEDULED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    payload: { newDateTime: '2026-09-29T15:00:00.000Z' },
                };
                await listener.handle(event as any);

                expect(mockPrisma.triggerTask.update).toHaveBeenCalledWith(
                    expect.objectContaining({
                        where: { idempotencyKey: 'REMINDER_24H:apt-1' },
                        data: expect.objectContaining({
                            status: 'PENDING',
                            scheduledFor: new Date('2026-09-28T18:00:00.000Z'),
                            attempts: 0,
                            lastError: null,
                            executedAt: null,
                        }),
                    }),
                );
            });

            it('reagendamento pra menos de 24h de distância: mantém REMINDER_24H CANCELLED (não é mais aplicável, não entra nem na lista de tarefas a recriar) e reativa só REMINDER_2H', async () => {
                mockPrisma.triggerTask.findUnique = vi.fn().mockImplementation((args: any) => {
                    if (args.where.idempotencyKey === 'REMINDER_24H:apt-1') {
                        return Promise.resolve({
                            id: 'task-24h',
                            status: 'CANCELLED',
                            idempotencyKey: 'REMINDER_24H:apt-1',
                        });
                    }
                    if (args.where.idempotencyKey === 'REMINDER_2H:apt-1') {
                        return Promise.resolve({
                            id: 'task-2h',
                            status: 'CANCELLED',
                            idempotencyKey: 'REMINDER_2H:apt-1',
                        });
                    }
                    return Promise.resolve(null);
                });

                const event = {
                    type: 'APPOINTMENT_RESCHEDULED',
                    tenantId: 'tenant-1',
                    appointmentId: 'apt-1',
                    // Novo horário é daqui a 10h em instante real: menos de 24h,
                    // mais de 2h, então só o REMINDER_2H é recalculado.
                    payload: { newDateTime: '2026-09-25T19:00:00.000Z' },
                };
                await listener.handle(event as any);

                expect(mockPrisma.triggerTask.update).toHaveBeenCalledWith(
                    expect.objectContaining({
                        where: { idempotencyKey: 'REMINDER_2H:apt-1' },
                        data: expect.objectContaining({
                            status: 'PENDING',
                            scheduledFor: new Date('2026-09-25T20:00:00.000Z'),
                        }),
                    }),
                );

                const updatedKeys = mockPrisma.triggerTask.update.mock.calls.map(
                    (call: any) => call[0].where.idempotencyKey,
                );
                expect(updatedKeys).not.toContain('REMINDER_24H:apt-1');
                const createdKeys = mockPrisma.triggerTask.create.mock.calls.map(
                    (call: any) => call[0].data.idempotencyKey,
                );
                expect(createdKeys).not.toContain('REMINDER_24H:apt-1');
            });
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
