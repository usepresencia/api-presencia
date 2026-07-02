import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { CalendarConnection } from './calendar-provider.interface';
import type { ICalendarConnectionRepository } from './calendar-connection.repository.interface';

@Injectable()
export class CalendarConnectionPrismaRepository implements ICalendarConnectionRepository {
    constructor(private readonly prisma: PrismaService) {}

    /** Busca a conexão de calendário de um profissional por provider dentro do tenant. */
    async findByProfessionalAndProvider(
        tenantId: string,
        professionalProfileId: string,
        provider: 'google' | 'outlook',
    ): Promise<CalendarConnection | null> {
        const row = await this.prisma.calendarConnection.findFirst({
            where: { tenantId, professionalProfileId, provider },
        });
        return row ? this.toEntity(row) : null;
    }

    /** Busca uma conexão pelo ID. Retorna `null` se não encontrada. */
    async findById(id: string): Promise<CalendarConnection | null> {
        const row = await this.prisma.calendarConnection.findUnique({ where: { id } });
        return row ? this.toEntity(row) : null;
    }

    async findByWatchChannel(
        channelId: string,
        resourceId: string,
    ): Promise<CalendarConnection | null> {
        const row = await this.prisma.calendarConnection.findFirst({
            where: { watchChannelId: channelId, watchResourceId: resourceId },
        });
        return row ? this.toEntity(row) : null;
    }

    async findByGraphSubscriptionId(subscriptionId: string): Promise<CalendarConnection | null> {
        const row = await this.prisma.calendarConnection.findFirst({
            where: { watchSubscriptionId: subscriptionId },
        });
        return row ? this.toEntity(row) : null;
    }

    async findAllByProfessional(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<CalendarConnection[]> {
        const rows = await this.prisma.calendarConnection.findMany({
            where: { tenantId, professionalProfileId },
        });
        return rows.map(r => this.toEntity(r));
    }

    /** Cria ou atualiza (upsert) uma conexão de calendário. */
    async save(connection: CalendarConnection): Promise<void> {
        await this.prisma.calendarConnection.upsert({
            where: { id: connection.id },
            create: {
                id: connection.id,
                tenantId: connection.tenantId,
                professionalProfileId: connection.professionalProfileId,
                provider: connection.provider,
                refreshToken: connection.refreshToken,
                accessToken: connection.accessToken,
                accessTokenExpiresAt: connection.accessTokenExpiresAt,
                providerUserId: connection.providerUserId,
                calendarId: connection.calendarId,
                watchChannelId: connection.watchChannelId,
                watchResourceId: connection.watchResourceId,
                watchSubscriptionId: connection.watchSubscriptionId,
                watchExpiration: connection.watchExpiration,
            },
            update: {
                refreshToken: connection.refreshToken,
                accessToken: connection.accessToken,
                accessTokenExpiresAt: connection.accessTokenExpiresAt,
                providerUserId: connection.providerUserId,
                calendarId: connection.calendarId,
                watchChannelId: connection.watchChannelId,
                watchResourceId: connection.watchResourceId,
                watchSubscriptionId: connection.watchSubscriptionId,
                watchExpiration: connection.watchExpiration,
            },
        });
    }

    /** Atualiza o access token e sua data de expiração. */
    async updateTokens(
        id: string,
        data: { accessToken: string; accessTokenExpiresAt: Date },
    ): Promise<void> {
        await this.prisma.calendarConnection.update({
            where: { id },
            data: {
                accessToken: data.accessToken,
                accessTokenExpiresAt: data.accessTokenExpiresAt,
            },
        });
    }

    async updateWatch(
        id: string,
        info: {
            channelId?: string | null;
            resourceId?: string | null;
            subscriptionId?: string | null;
            expiration: Date | null;
        },
    ): Promise<void> {
        await this.prisma.calendarConnection.update({
            where: { id },
            data: {
                watchChannelId: info.channelId,
                watchResourceId: info.resourceId,
                watchSubscriptionId: info.subscriptionId,
                watchExpiration: info.expiration,
            },
        });
    }

    /** Remove permanentemente a conexão. */
    async delete(id: string): Promise<void> {
        await this.prisma.calendarConnection.delete({ where: { id } });
    }

    /** Retorna todas as conexões com watch (Google channel ou Outlook subscription) prestes a expirar (antes de `before`). */
    async findAllWithExpiringWatch(before: Date): Promise<CalendarConnection[]> {
        const rows = await this.prisma.calendarConnection.findMany({
            where: {
                watchExpiration: { lte: before },
                OR: [{ watchChannelId: { not: null } }, { watchSubscriptionId: { not: null } }],
            },
        });
        return rows.map(row => this.toEntity(row));
    }

    private toEntity(row: {
        id: string;
        tenantId: string;
        professionalProfileId: string;
        provider: string;
        refreshToken: string;
        accessToken: string | null;
        accessTokenExpiresAt: Date | null;
        providerUserId: string | null;
        calendarId: string | null;
        watchChannelId: string | null;
        watchResourceId: string | null;
        watchSubscriptionId: string | null;
        watchExpiration: Date | null;
        createdAt: Date;
        updatedAt: Date;
    }): CalendarConnection {
        return {
            id: row.id,
            tenantId: row.tenantId,
            professionalProfileId: row.professionalProfileId,
            provider: row.provider as 'google' | 'outlook',
            refreshToken: row.refreshToken,
            accessToken: row.accessToken,
            accessTokenExpiresAt: row.accessTokenExpiresAt,
            providerUserId: row.providerUserId,
            calendarId: row.calendarId,
            watchChannelId: row.watchChannelId,
            watchResourceId: row.watchResourceId,
            watchSubscriptionId: row.watchSubscriptionId,
            watchExpiration: row.watchExpiration,
        };
    }
}
