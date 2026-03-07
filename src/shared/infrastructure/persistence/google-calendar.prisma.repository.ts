import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type {
    CalendarBlock,
    GoogleCalendarConnection,
    ICalendarBlockRepository,
    IGoogleCalendarConnectionRepository,
} from '@/shared/model/repositories/google-calendar.repository.interface';

@Injectable()
export class GoogleCalendarConnectionPrismaRepository implements IGoogleCalendarConnectionRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findByProfessionalProfileId(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<GoogleCalendarConnection | null> {
        const row = await this.prisma.googleCalendarConnection.findFirst({
            where: { tenantId, professionalProfileId },
        });
        if (!row) return null;
        return {
            id: row.id,
            tenantId: row.tenantId,
            professionalProfileId: row.professionalProfileId,
            googleUserId: row.googleUserId,
            refreshToken: row.refreshToken,
            accessToken: row.accessToken,
            accessTokenExpiresAt: row.accessTokenExpiresAt,
            calendarId: row.calendarId,
            watchChannelId: row.watchChannelId,
            watchResourceId: row.watchResourceId,
            watchExpiration: row.watchExpiration,
        };
    }

    async save(connection: GoogleCalendarConnection): Promise<void> {
        await this.prisma.googleCalendarConnection.upsert({
            where: { id: connection.id },
            create: {
                id: connection.id,
                tenantId: connection.tenantId,
                professionalProfileId: connection.professionalProfileId,
                googleUserId: connection.googleUserId,
                refreshToken: connection.refreshToken,
                accessToken: connection.accessToken,
                accessTokenExpiresAt: connection.accessTokenExpiresAt,
                calendarId: connection.calendarId,
                watchChannelId: connection.watchChannelId,
                watchResourceId: connection.watchResourceId,
                watchExpiration: connection.watchExpiration,
            },
            update: {
                refreshToken: connection.refreshToken,
                accessToken: connection.accessToken,
                accessTokenExpiresAt: connection.accessTokenExpiresAt,
                calendarId: connection.calendarId,
                watchChannelId: connection.watchChannelId,
                watchResourceId: connection.watchResourceId,
                watchExpiration: connection.watchExpiration,
            },
        });
    }

    async updateTokens(
        id: string,
        data: { accessToken: string; accessTokenExpiresAt: Date },
    ): Promise<void> {
        await this.prisma.googleCalendarConnection.update({
            where: { id },
            data: {
                accessToken: data.accessToken,
                accessTokenExpiresAt: data.accessTokenExpiresAt,
            },
        });
    }
}

@Injectable()
export class CalendarBlockPrismaRepository implements ICalendarBlockRepository {
    constructor(private readonly prisma: PrismaService) {}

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
                source: 'google',
                OR: [
                    {
                        start: { lte: end },
                        end: { gte: start },
                    },
                ],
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
}
