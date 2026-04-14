import { ScoreCalculatorService } from './score-calculator.service';

describe('ScoreCalculatorService', () => {
    const service = new ScoreCalculatorService();

    describe('calculate', () => {
        it('retorna defaults quando totalAppointments === 0', () => {
            const result = service.calculate({
                totalAppointments: 0,
                completedCount: 0,
                cancelledCount: 0,
                noShowCount: 0,
                rescheduledCount: 0,
                confirmedOnTimeCount: 0,
            });

            expect(result.attendanceRate).toBe(1.0);
            expect(result.noShowRate).toBe(0.0);
            expect(result.reliabilityScore).toBe(0.8);
        });

        it('calcula attendanceRate corretamente', () => {
            const result = service.calculate({
                totalAppointments: 10,
                completedCount: 8,
                cancelledCount: 2,
                noShowCount: 0,
                rescheduledCount: 0,
                confirmedOnTimeCount: 8,
            });

            expect(result.attendanceRate).toBe(0.8);
        });

        it('calcula noShowRate corretamente', () => {
            const result = service.calculate({
                totalAppointments: 10,
                completedCount: 8,
                cancelledCount: 0,
                noShowCount: 2,
                rescheduledCount: 0,
                confirmedOnTimeCount: 8,
            });

            expect(result.noShowRate).toBe(0.2);
        });

        it('calcula reliabilityScore com pesos corretos', () => {
            const result = service.calculate({
                totalAppointments: 10,
                completedCount: 9,
                cancelledCount: 0,
                noShowCount: 1,
                rescheduledCount: 0,
                confirmedOnTimeCount: 9,
            });

            expect(result.reliabilityScore).toBeGreaterThan(0.5);
            expect(result.reliabilityScore).toBeLessThanOrEqual(1);
        });

        it('todos os scores estão entre 0 e 1', () => {
            const result = service.calculate({
                totalAppointments: 20,
                completedCount: 15,
                cancelledCount: 2,
                noShowCount: 3,
                rescheduledCount: 5,
                confirmedOnTimeCount: 12,
            });

            expect(result.attendanceRate).toBeGreaterThanOrEqual(0);
            expect(result.attendanceRate).toBeLessThanOrEqual(1);
            expect(result.noShowRate).toBeGreaterThanOrEqual(0);
            expect(result.rescheduleRate).toBeGreaterThanOrEqual(0);
            expect(result.confirmationRate).toBeLessThanOrEqual(1);
            expect(result.reliabilityScore).toBeGreaterThanOrEqual(0);
            expect(result.reliabilityScore).toBeLessThanOrEqual(1);
        });
    });

    describe('applyGreatClientBonus', () => {
        it('adiciona 0.02 ao score', () => {
            const result = service.applyGreatClientBonus(0.5);
            expect(result).toBe(0.52);
        });

        it('não ultrapassa 1.0', () => {
            const result = service.applyGreatClientBonus(0.99);
            expect(result).toBeLessThanOrEqual(1.0);
        });

        it('mantém score > 1.0 como 1.0', () => {
            const result = service.applyGreatClientBonus(0.95);
            expect(result).toBeLessThanOrEqual(1.0);
        });

        it('adiciona 0.02 para scores baixos', () => {
            const result = service.applyGreatClientBonus(0.1);
            expect(result).toBe(0.12);
        });
    });
});
