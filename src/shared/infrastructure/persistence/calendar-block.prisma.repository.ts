import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type {
    CalendarBlock,
    ICalendarBlockRepository,
} from '@/shared/model/repositories/calendar-block.repository.interface';

@Injectable()
export class CalendarBlockPrismaRepository implements ICalendarBlockRepository {
    constructor(private readonly prisma: PrismaService) {}

    /** Cria ou atualiza um bloqueio de agenda sincronizado de uma fonte externa (ex: Google Calendar, Outlook). */
    async upsertBlock(data: {
        tenantId: string;
        professionalProfileId: string;
        source: string;
        externalEventId: string;
        calendarId: string;
        start: Date;
        end: Date;
    }): Promise<CalendarBlock> {
        const row = await this.prisma.calendarBlock.upsert({
            where: {
                professionalProfileId_externalEventId_calendarId: {
                    professionalProfileId: data.professionalProfileId,
                    externalEventId: data.externalEventId,
                    calendarId: data.calendarId,
                },
            },
            create: {
                tenantId: data.tenantId,
                professionalProfileId: data.professionalProfileId,
                source: data.source,
                externalEventId: data.externalEventId,
                calendarId: data.calendarId,
                start: data.start,
                end: data.end,
            },
            update: {
                start: data.start,
                end: data.end,
            },
        });
        return {
            id: row.id,
            tenantId: row.tenantId,
            professionalProfileId: row.professionalProfileId,
            source: row.source,
            externalEventId: row.externalEventId,
            calendarId: row.calendarId,
            start: row.start,
            end: row.end,
        };
    }

    /** Lista bloqueios de agenda de um profissional que se sobrepõem ao intervalo `[start, end]`, de qualquer fonte externa. */
    async listBlocksInRange(
        tenantId: string,
        professionalProfileId: string,
        start: Date,
        end: Date,
    ): Promise<CalendarBlock[]> {
        const rows = await this.prisma.calendarBlock.findMany({
            where: {
                tenantId,
                professionalProfileId,
                start: { lte: end },
                end: { gte: start },
            },
        });
        return rows.map(row => ({
            id: row.id,
            tenantId: row.tenantId,
            professionalProfileId: row.professionalProfileId,
            source: row.source,
            externalEventId: row.externalEventId,
            calendarId: row.calendarId,
            start: row.start,
            end: row.end,
        }));
    }

    /** Remove um bloqueio de agenda pela sua chave única de origem externa. Idempotente. */
    async deleteByExternalEventId(
        professionalProfileId: string,
        externalEventId: string,
        calendarId: string,
    ): Promise<void> {
        await this.prisma.calendarBlock
            .delete({
                where: {
                    professionalProfileId_externalEventId_calendarId: {
                        professionalProfileId,
                        externalEventId,
                        calendarId,
                    },
                },
            })
            .catch((err: Error & { code?: string }) => {
                if (err.code !== 'P2025') throw err;
            });
    }
}
