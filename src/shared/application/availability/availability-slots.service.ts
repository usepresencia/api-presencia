import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { IProfessionalRepository } from '@/shared/model/repositories/professional.repository.interface';
import type { IAppointmentRepository } from '@/shared/model/repositories/appointment.repository.interface';
import type { IServiceRepository } from '@/shared/model/repositories/service.repository.interface';
import { AppointmentStatus } from '@/shared/model/value-objects/appointment-status.vo';
import { agendaNow } from '@/shared/utils/agenda-clock';
import {
    APPOINTMENT_REPOSITORY,
    PROFESSIONAL_REPOSITORY,
    SERVICE_REPOSITORY,
    CALENDAR_BLOCK_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { ICalendarBlockRepository } from '@/shared/model/repositories/google-calendar.repository.interface';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import {
    mergeIntervals,
    subtractIntervals,
    generateStarts,
    applyOverrunToWorkWindows,
    minutesToIsoDate,
    timeStringToMinutes,
    DISPLAY_SLOT_MINUTES,
    COMPUTE_GRANULARITY_MINUTES,
    type IntervalMinutes,
} from './availability-intervals';

const DEFAULT_SERVICE_DURATION_MINUTES = 30;

export interface AvailableSlotsResult {
    standardStarts: string[];
    quickFitStarts: string[];
}

@Injectable()
export class AvailabilitySlotsService {
    private readonly logger = new Logger(AvailabilitySlotsService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly config: ConfigService,
        @Inject(PROFESSIONAL_REPOSITORY)
        private readonly professionalRepo: IProfessionalRepository,
        @Inject(APPOINTMENT_REPOSITORY)
        private readonly appointmentRepo: IAppointmentRepository,
        @Inject(SERVICE_REPOSITORY)
        private readonly serviceRepo: IServiceRepository,
        @Inject(CALENDAR_BLOCK_REPOSITORY)
        private readonly calendarBlocks: ICalendarBlockRepository,
    ) {}

    /**
     * Returns available slot start times for a professional on a given date.
     * Uses interval-based logic: workWindows − busyWindows = freeWindows, then generateStarts.
     */
    async getAvailableSlots(
        tenantId: string,
        professionalProfileId: string,
        date: string,
        options?: { serviceId?: string; durationMinutes?: number },
    ): Promise<AvailableSlotsResult> {
        const profile = await this.professionalRepo.findById(professionalProfileId, {
            includeServices: false,
        });
        if (!profile || profile.tenantId !== tenantId) {
            return { standardStarts: [], quickFitStarts: [] };
        }

        // 'date' e um dia de agenda (Brasilia gravada como UTC): 'Z' explicito
        // evita depender do fuso do processo pra achar o dia da semana e os
        // limites do dia.
        const d = new Date(date + 'T12:00:00.000Z');
        if (Number.isNaN(d.getTime())) return { standardStarts: [], quickFitStarts: [] };
        const dayOfWeek = d.getUTCDay();
        const dayStart = new Date(date + 'T00:00:00.000Z');
        const dayEnd = new Date(date + 'T23:59:59.999Z');
        if (Number.isNaN(dayStart.getTime())) return { standardStarts: [], quickFitStarts: [] };

        const availabilityRows = await this.prisma.professionalAvailability.findMany({
            where: { professionalProfileId, dayOfWeek },
        });
        if (!availabilityRows.length) return { standardStarts: [], quickFitStarts: [] };

        let durationMinutes = DEFAULT_SERVICE_DURATION_MINUTES;
        if (options?.durationMinutes != null) {
            // Duração somada de uma ordem com vários serviços (ver session-order.ts).
            durationMinutes = options.durationMinutes;
        } else if (options?.serviceId) {
            const service = await this.serviceRepo.findByIdAndProfessionalId(
                options.serviceId,
                professionalProfileId,
            );
            // Serviço que não ocupa agenda (ex.: lavagem) tem prazo de entrega, não
            // duração de atendimento: busca com a duração padrão.
            if (service && service.occupiesSchedule !== false) {
                durationMinutes = service.durationMinutes;
            }
        }

        const workWindows = this.buildWorkWindows(
            availabilityRows as { startTime: string; endTime: string }[],
            date,
        );
        const workWithOverrun =
            profile.allowOverrun && durationMinutes > 0
                ? applyOverrunToWorkWindows(workWindows, durationMinutes)
                : workWindows;

        const appointments = await this.appointmentRepo.findManyByProfessionalProfileId(
            tenantId,
            professionalProfileId,
            { dateFrom: dayStart, dateTo: dayEnd },
        );
        const calendarBlocks = await this.calendarBlocks.listBlocksInRange(
            tenantId,
            professionalProfileId,
            dayStart,
            dayEnd,
        );
        const busyWindows = this.buildBusyWindows(appointments, calendarBlocks, date);
        const freeWindows = subtractIntervals(workWithOverrun, busyWindows);

        let standardStarts = generateStarts(freeWindows, durationMinutes, DISPLAY_SLOT_MINUTES);
        let quickFitStarts = generateStarts(
            freeWindows,
            durationMinutes,
            COMPUTE_GRANULARITY_MINUTES,
        );

        const now = agendaNow();
        if (date === now.toISOString().slice(0, 10)) {
            // Em ms desde a meia-noite (não só minutos) pra não oferecer o minuto
            // corrente quando ele já passou em segundos (ex.: 9h15m40s ainda
            // deixava passar o início das 9h15).
            const nowMsOfDay =
                now.getUTCHours() * 3_600_000 +
                now.getUTCMinutes() * 60_000 +
                now.getUTCSeconds() * 1_000 +
                now.getUTCMilliseconds();
            standardStarts = standardStarts.filter(m => m * 60_000 >= nowMsOfDay);
            quickFitStarts = quickFitStarts.filter(m => m * 60_000 >= nowMsOfDay);
        }

        if (this.config.get<boolean>('DEBUG_AVAILABILITY')) {
            this.logger.debug('[DEBUG_AVAILABILITY]', {
                date,
                dayOfWeek,
                allowOverrun: profile.allowOverrun,
                durationMinutes,
                workWindows,
                workWithOverrun,
                busyWindows,
                freeWindows,
                standardStartsMinutes: standardStarts,
                quickFitStartsMinutes: quickFitStarts,
            });
        }

        return {
            standardStarts: standardStarts.map(m => minutesToIsoDate(date, m)),
            quickFitStarts: quickFitStarts.map(m => minutesToIsoDate(date, m)),
        };
    }

    private buildWorkWindows(
        rows: { startTime: string; endTime: string }[],
        _dateStr: string,
    ): IntervalMinutes[] {
        const intervals: IntervalMinutes[] = rows.map(row => [
            timeStringToMinutes(row.startTime),
            timeStringToMinutes(row.endTime),
        ]);
        return mergeIntervals(intervals.sort((a, b) => a[0] - b[0]));
    }

    private buildBusyWindows(
        appointments: {
            dateTime: Date;
            status: string;
            serviceDurationSnapshot?: number | null;
        }[],
        calendarBlocks: { start: Date; end: Date }[],
        dateStr: string,
    ): IntervalMinutes[] {
        const dayStartUtcMs = new Date(dateStr + 'T00:00:00.000Z').getTime();
        const dayEndUtcMs = dayStartUtcMs + 24 * 60 * 60 * 1000 - 1;
        const intervals: IntervalMinutes[] = [];
        for (const a of appointments) {
            if (a.status === AppointmentStatus.cancelled) continue;
            const t = a.dateTime.getTime();
            if (t < dayStartUtcMs || t > dayEndUtcMs) continue;
            const startMin = ((t - dayStartUtcMs) / (60 * 1000)) as number;
            const duration = (a.serviceDurationSnapshot ??
                DEFAULT_SERVICE_DURATION_MINUTES) as number;
            intervals.push([startMin, startMin + duration]);
        }
        for (const block of calendarBlocks) {
            const startMs = block.start.getTime();
            const endMs = block.end.getTime();
            if (endMs <= dayStartUtcMs || startMs >= dayEndUtcMs) continue;
            const clampedStart = Math.max(startMs, dayStartUtcMs);
            const clampedEnd = Math.min(endMs, dayEndUtcMs);
            const startMin = ((clampedStart - dayStartUtcMs) / (60 * 1000)) as number;
            const endMin = ((clampedEnd - dayStartUtcMs) / (60 * 1000)) as number;
            intervals.push([startMin, endMin]);
        }
        return mergeIntervals(intervals);
    }

    /**
     * Returns total available hours in the date range for the professional.
     */
    async getTotalHoursInRange(
        tenantId: string,
        professionalProfileId: string,
        dateFrom: Date,
        dateTo: Date,
    ): Promise<number> {
        const profile = await this.professionalRepo.findById(professionalProfileId, {
            includeServices: false,
        });
        if (!profile || profile.tenantId !== tenantId) return 0;

        // dateFrom/dateTo sao dias de agenda (Brasilia gravada como UTC): setUTCHours
        // evita depender do fuso do processo pra achar os limites do dia.
        const start = new Date(dateFrom);
        start.setUTCHours(0, 0, 0, 0);
        const end = new Date(dateTo);
        end.setUTCHours(23, 59, 59, 999);
        if (start.getTime() > end.getTime()) return 0;

        const allRows = await this.prisma.professionalAvailability.findMany({
            where: { professionalProfileId },
        });
        if (!allRows.length) return 0;

        const rowsByDay = new Map<number, typeof allRows>();
        for (const row of allRows) {
            const list = rowsByDay.get(row.dayOfWeek) ?? [];
            list.push(row);
            rowsByDay.set(row.dayOfWeek, list);
        }

        let totalMinutes = 0;
        const current = new Date(start);
        while (current.getTime() <= end.getTime()) {
            // getUTCDay/dateStr em UTC: current representa um dia de agenda, e
            // getDay() local desalinharia o dia da semana do fuso do processo.
            const dayOfWeek = current.getUTCDay();
            const dateStr = current.toISOString().slice(0, 10);
            const rows = rowsByDay.get(dayOfWeek) ?? [];
            for (const row of rows) {
                const startDate = new Date(dateStr + 'T' + row.startTime);
                const endDate = new Date(dateStr + 'T' + row.endTime);
                if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) continue;
                totalMinutes += (endDate.getTime() - startDate.getTime()) / (60 * 1000);
            }
            current.setUTCDate(current.getUTCDate() + 1);
        }
        return totalMinutes / 60;
    }
}
