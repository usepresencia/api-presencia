import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import type {
    EmailIntegrationConnection,
    IEmailIntegrationConnectionRepository,
} from '@/shared/model/repositories/email-integration.repository.interface';

@Injectable()
export class EmailIntegrationConnectionPrismaRepository implements IEmailIntegrationConnectionRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findByProfessionalAndProvider(
        tenantId: string,
        professionalProfileId: string,
        provider: 'gmail' | 'outlook',
    ): Promise<EmailIntegrationConnection | null> {
        const row = await this.prisma.emailIntegrationConnection.findFirst({
            where: { tenantId, professionalProfileId, provider },
        });
        return row ? this.toEntity(row) : null;
    }

    async findById(id: string): Promise<EmailIntegrationConnection | null> {
        const row = await this.prisma.emailIntegrationConnection.findUnique({ where: { id } });
        return row ? this.toEntity(row) : null;
    }

    async findByGraphSubscriptionId(
        subscriptionId: string,
    ): Promise<EmailIntegrationConnection | null> {
        const row = await this.prisma.emailIntegrationConnection.findFirst({
            where: { graphSubscriptionId: subscriptionId },
        });
        return row ? this.toEntity(row) : null;
    }

    async save(connection: EmailIntegrationConnection): Promise<void> {
        await this.prisma.emailIntegrationConnection.upsert({
            where: { id: connection.id },
            create: {
                id: connection.id,
                tenantId: connection.tenantId,
                professionalProfileId: connection.professionalProfileId,
                provider: connection.provider,
                refreshToken: connection.refreshToken,
                accessToken: connection.accessToken,
                accessTokenExpiresAt: connection.accessTokenExpiresAt,
                gmailPubSubTopic: connection.gmailPubSubTopic,
                gmailEmailAddress: connection.gmailEmailAddress,
                gmailHistoryId: connection.gmailHistoryId,
                graphSubscriptionId: connection.graphSubscriptionId,
                graphSubscriptionExp: connection.graphSubscriptionExp,
            },
            update: {
                refreshToken: connection.refreshToken,
                accessToken: connection.accessToken,
                accessTokenExpiresAt: connection.accessTokenExpiresAt,
                gmailPubSubTopic: connection.gmailPubSubTopic,
                gmailEmailAddress: connection.gmailEmailAddress,
                gmailHistoryId: connection.gmailHistoryId,
                graphSubscriptionId: connection.graphSubscriptionId,
                graphSubscriptionExp: connection.graphSubscriptionExp,
            },
        });
    }

    async updateTokens(
        id: string,
        data: { accessToken: string; accessTokenExpiresAt: Date },
    ): Promise<void> {
        await this.prisma.emailIntegrationConnection.update({
            where: { id },
            data: {
                accessToken: data.accessToken,
                accessTokenExpiresAt: data.accessTokenExpiresAt,
            },
        });
    }

    async updateGmailHistoryId(id: string, historyId: string): Promise<void> {
        await this.prisma.emailIntegrationConnection.update({
            where: { id },
            data: { gmailHistoryId: historyId },
        });
    }

    async updateGmailEmailAddress(id: string, emailAddress: string): Promise<void> {
        await this.prisma.emailIntegrationConnection.update({
            where: { id },
            data: { gmailEmailAddress: emailAddress },
        });
    }

    async updateGraphSubscription(
        id: string,
        data: { graphSubscriptionId: string; graphSubscriptionExp: Date },
    ): Promise<void> {
        await this.prisma.emailIntegrationConnection.update({
            where: { id },
            data: {
                graphSubscriptionId: data.graphSubscriptionId,
                graphSubscriptionExp: data.graphSubscriptionExp,
            },
        });
    }

    async delete(id: string): Promise<void> {
        await this.prisma.emailIntegrationConnection.delete({ where: { id } }).catch(() => {});
    }

    async findAllByProfessional(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<EmailIntegrationConnection[]> {
        const rows = await this.prisma.emailIntegrationConnection.findMany({
            where: { tenantId, professionalProfileId },
        });
        return rows.map(r => this.toEntity(r));
    }

    async findAllExpiringGraphSubscriptions(before: Date): Promise<EmailIntegrationConnection[]> {
        const rows = await this.prisma.emailIntegrationConnection.findMany({
            where: {
                provider: 'outlook',
                graphSubscriptionId: { not: null },
                graphSubscriptionExp: { lte: before },
            },
        });
        return rows.map(r => this.toEntity(r));
    }

    async findAllGmailConnectionsUpdatedBefore(
        before: Date,
    ): Promise<EmailIntegrationConnection[]> {
        const rows = await this.prisma.emailIntegrationConnection.findMany({
            where: {
                provider: 'gmail',
                updatedAt: { lte: before },
            },
        });
        return rows.map(r => this.toEntity(r));
    }

    private toEntity(row: {
        id: string;
        tenantId: string;
        professionalProfileId: string;
        provider: string;
        refreshToken: string;
        accessToken: string | null;
        accessTokenExpiresAt: Date | null;
        gmailPubSubTopic: string | null;
        gmailEmailAddress: string | null;
        gmailHistoryId: string | null;
        graphSubscriptionId: string | null;
        graphSubscriptionExp: Date | null;
    }): EmailIntegrationConnection {
        return {
            id: row.id,
            tenantId: row.tenantId,
            professionalProfileId: row.professionalProfileId,
            provider: row.provider as 'gmail' | 'outlook',
            refreshToken: row.refreshToken,
            accessToken: row.accessToken,
            accessTokenExpiresAt: row.accessTokenExpiresAt,
            gmailPubSubTopic: row.gmailPubSubTopic,
            gmailEmailAddress: row.gmailEmailAddress,
            gmailHistoryId: row.gmailHistoryId,
            graphSubscriptionId: row.graphSubscriptionId,
            graphSubscriptionExp: row.graphSubscriptionExp,
        };
    }
}
