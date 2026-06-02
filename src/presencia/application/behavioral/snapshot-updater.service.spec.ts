import { BehaviorSnapshotListener } from './snapshot-updater.service';
import { ScoreCalculatorService } from './score-calculator.service';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('BehaviorSnapshotListener', () => {
    let listener: BehaviorSnapshotListener;
    let mockPrisma: any;
    let scoreCalculator: ScoreCalculatorService;

    beforeEach(() => {
        scoreCalculator = new ScoreCalculatorService();

        mockPrisma = {
            contactBehaviorSnapshot: {
                upsert: vi.fn().mockResolvedValue({
                    totalAppointments: 5,
                    completedCount: 4,
                    cancelledCount: 1,
                    noShowCount: 0,
                    rescheduledCount: 0,
                    confirmedOnTimeCount: 4,
                    lastVisitAt: new Date(),
                }),
            },
        };

        listener = new BehaviorSnapshotListener(mockPrisma, scoreCalculator);
    });

    describe('handle', () => {
        it('ignora eventos não-relacionados a agendamentos', async () => {
            const event = {
                type: 'USER_CREATED',
                tenantId: 'tenant-1',
            };
            await listener.handle(event as any);
            expect(mockPrisma.contactBehaviorSnapshot.upsert).not.toHaveBeenCalled();
        });

        it('processa APPOINTMENT_COMPLETED', async () => {
            const event = {
                type: 'APPOINTMENT_COMPLETED',
                tenantId: 'tenant-1',
                contactId: 'contact-1',
            };
            await listener.handle(event as any);
            expect(mockPrisma.contactBehaviorSnapshot.upsert).toHaveBeenCalled();
        });

        it('processa APPOINTMENT_CANCELLED', async () => {
            const event = {
                type: 'APPOINTMENT_CANCELLED',
                tenantId: 'tenant-1',
                contactId: 'contact-1',
            };
            await listener.handle(event as any);
            expect(mockPrisma.contactBehaviorSnapshot.upsert).toHaveBeenCalled();
        });

        it('processa APPOINTMENT_NO_SHOW', async () => {
            const event = {
                type: 'APPOINTMENT_NO_SHOW',
                tenantId: 'tenant-1',
                contactId: 'contact-1',
            };
            await listener.handle(event as any);
            expect(mockPrisma.contactBehaviorSnapshot.upsert).toHaveBeenCalled();
        });

        it('trata erros com logging', async () => {
            mockPrisma.contactBehaviorSnapshot.upsert.mockRejectedValue(new Error('DB error'));
            const event = {
                type: 'APPOINTMENT_COMPLETED',
                tenantId: 'tenant-1',
                contactId: 'contact-1',
            };
            await expect(listener.handle(event as any)).resolves.not.toThrow();
        });
    });
});
