import { Injectable } from '@nestjs/common';

export interface ScoreInput {
    totalAppointments: number;
    completedCount: number;
    cancelledCount: number;
    noShowCount: number;
    rescheduledCount: number;
    confirmedOnTimeCount: number;
}

export interface ScoreOutput {
    attendanceRate: number;
    noShowRate: number;
    rescheduleRate: number;
    confirmationRate: number;
    reliabilityScore: number;
}

@Injectable()
export class ScoreCalculatorService {
    calculate(input: ScoreInput): ScoreOutput {
        const {
            totalAppointments,
            completedCount,
            cancelledCount,
            noShowCount,
            rescheduledCount,
            confirmedOnTimeCount,
        } = input;

        if (totalAppointments === 0) {
            return {
                attendanceRate: 1.0,
                noShowRate: 0.0,
                rescheduleRate: 0.0,
                confirmationRate: 1.0,
                reliabilityScore: 0.8,
            };
        }

        const attendanceRate = completedCount / totalAppointments;
        const noShowRate = noShowCount / totalAppointments;
        const rescheduleRate = rescheduledCount / totalAppointments;
        const confirmationRate = completedCount > 0 ? confirmedOnTimeCount / completedCount : 1.0;

        const score = this.computeReliabilityScore(
            attendanceRate,
            noShowRate,
            rescheduleRate,
            cancelledCount / totalAppointments,
        );

        return {
            attendanceRate: round(attendanceRate),
            noShowRate: round(noShowRate),
            rescheduleRate: round(rescheduleRate),
            confirmationRate: round(confirmationRate),
            reliabilityScore: round(score),
        };
    }

    applyGreatClientBonus(currentScore: number): number {
        return round(Math.min(1.0, currentScore + 0.02));
    }

    private computeReliabilityScore(
        attendanceRate: number,
        noShowRate: number,
        rescheduleRate: number,
        cancellationRate: number,
    ): number {
        const score =
            0.5 * attendanceRate +
            0.25 * (1 - noShowRate) +
            0.15 * (1 - cancellationRate) +
            0.1 * (1 - rescheduleRate);

        return Math.max(0, Math.min(1, score));
    }
}

function round(value: number, decimals = 4): number {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
}
