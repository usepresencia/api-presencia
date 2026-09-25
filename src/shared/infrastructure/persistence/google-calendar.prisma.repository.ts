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

    /** Busca a conexão Google Calendar de um profissional dentro do tenant. */
    async findByProfessionalProfileId(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<GoogleCalendarConnection | null> {
        const row = await this.prisma.googleCalendarConnection.findFirst({
            where: { tenantId, professionalProfileId },
        });
        return row ? this.toEntity(row) : null;
    }

    /** Cria ou atualiza (upsert) uma conexão Google Calendar. */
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

    /** Busca uma conexão pelo ID. Retorna `null` se não encontrada. */
    async findById(id: string): Promise<GoogleCalendarConnection | null> {
        const row = await this.prisma.googleCalendarConnection.findUnique({ where: { id } });
        return row ? this.toEntity(row) : null;
    }

    /** Atualiza o access token e sua data de expiração. */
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

    /** Remove permanentemente a conexão. */
    async delete(id: string): Promise<void> {
        await this.prisma.googleCalendarConnection.delete({ where: { id } });
    }

    /** Retorna todas as conexões com watch channel prestes a expirar (antes de `before`). */
    async findAllWithExpiringWatch(before: Date): Promise<GoogleCalendarConnection[]> {
        const rows = await this.prisma.googleCalendarConnection.findMany({
            where: {
                watchChannelId: { not: null },
                watchExpiration: { lte: before },
            },
        });
        return rows.map(row => this.toEntity(row));
    }

    private toEntity(row: {
        id: string;
        tenantId: string;
        professionalProfileId: string;
        googleUserId: string;
        refreshToken: string;
        accessToken: string | null;
        accessTokenExpiresAt: Date | null;
        calendarId: string | null;
        watchChannelId: string | null;
        watchResourceId: string | null;
        watchExpiration: Date | null;
    }): GoogleCalendarConnection {
        return {
            id: row.id,
            tenantId: row.tenantId,
            professionalProfileId: row.professionalProfileId,
            googleUserId: row.googleUserId,
            refreshToken: row.refreshToken,
            accessToken: row.accessToken,
            accessTokenExpiresAt: row.accessTokenExpiresAt,
            calendarId: row.calendarId ?? '',
            watchChannelId: row.watchChannelId,
            watchResourceId: row.watchResourceId,
            watchExpiration: row.watchExpiration,
        };
    }
}

@Injectable()
export class CalendarBlockPrismaRepository implements ICalendarBlockRepository {
    constructor(private readonly prisma: PrismaService) {}

    /** Cria ou atualiza um bloqueio de agenda sincronizado de uma fonte externa (ex: Google Calendar). */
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

    /** Lista bloqueios de agenda de um profissional que se sobrepõem ao intervalo `[start, end]`. */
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

    /** Remove bloqueios do Google da janela cujo evento não veio na última listagem. */
    async deleteGoogleBlocksNotIn(params: {
        tenantId: string;
        professionalProfileId: string;
        calendarId: string;
        windowStart: Date;
        windowEnd: Date;
        keepEventIds: string[];
    }): Promise<number> {
        const result = await this.prisma.calendarBlock.deleteMany({
            where: {
                tenantId: params.tenantId,
                professionalProfileId: params.professionalProfileId,
                calendarId: params.calendarId,
                source: 'google',
                // timeMax do Google é exclusivo
                start: { gte: params.windowStart, lt: params.windowEnd },
                externalEventId: { notIn: params.keepEventIds },
            },
        });
        return result.count;
    }
}
