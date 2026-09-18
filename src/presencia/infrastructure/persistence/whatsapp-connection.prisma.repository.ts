import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IWhatsAppConnectionRepository } from '../../domain/whatsapp-connection.repository.interface';
import type {
    WhatsAppConnectionEntity,
    CreateWhatsAppConnectionData,
    UpdateWhatsAppConnectionData,
    UpdateWhatsAppConnectionTokenData,
    UpdateWhatsAppConnectionStatusData,
    UpdateWhatsAppConnectionHealthData,
} from '../../domain/whatsapp-connection.types';
import type { WhatsAppBlocker } from '../../domain/whatsapp-health.types';
import { Prisma, WhatsAppConnectionStatus } from '@prisma/client';

type WhatsAppConnectionRow = {
    id: string;
    tenantId: string;
    phoneNumberId: string;
    whatsAppBusinessAccountId: string;
    accessToken: string | null;
    accessTokenExpiresAt: Date | null;
    facebookUserId: string | null;
    connectionType: string;
    phoneNumberMasked: string | null;
    displayName: string | null;
    isDefault: boolean;
    status: string;
    provider: string;
    evolutionInstanceName: string | null;
    detectedMode: string;
    twoStepPin: string | null;
    healthBlockers: unknown;
    canReceive: boolean;
    canSendBusinessInitiated: boolean;
    lastHealthCheckAt: Date | null;
    qualityRating: string | null;
    businessVerificationStatus: string | null;
    messagingLimitTier: string | null;
    conversationsUsedToday: number | null;
    usageCheckedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
};

@Injectable()
export class WhatsAppConnectionPrismaRepository implements IWhatsAppConnectionRepository {
    constructor(private readonly prisma: PrismaService) {}

    /** Cria uma nova conexão WhatsApp para o tenant. */
    async create(data: CreateWhatsAppConnectionData): Promise<WhatsAppConnectionEntity> {
        const row = await this.prisma.whatsAppConnection.create({
            data: {
                tenantId: data.tenantId,
                phoneNumberId: data.phoneNumberId,
                whatsAppBusinessAccountId: data.whatsAppBusinessAccountId,
                accessToken: data.accessToken,
                facebookUserId: data.facebookUserId ?? null,
                connectionType: data.connectionType ?? 'coex',
                phoneNumberMasked: data.phoneNumberMasked ?? null,
                displayName: data.displayName ?? null,
                isDefault: data.isDefault ?? false,
                status: data.status,
                provider: data.provider ?? 'meta_cloud',
            },
        });
        return this.toEntity(row as WhatsAppConnectionRow);
    }

    /** Busca uma conexão pelo ID. Retorna `null` se não encontrada. */
    async findById(id: string): Promise<WhatsAppConnectionEntity | null> {
        const row = await this.prisma.whatsAppConnection.findUnique({
            where: { id },
        });
        return row ? this.toEntity(row as WhatsAppConnectionRow) : null;
    }

    /** Busca uma conexão garantindo que ela pertença ao tenant (evita vazamento entre tenants). */
    async findByTenantAndId(
        tenantId: string,
        id: string,
    ): Promise<WhatsAppConnectionEntity | null> {
        const row = await this.prisma.whatsAppConnection.findFirst({
            where: { id, tenantId },
        });
        return row ? this.toEntity(row as WhatsAppConnectionRow) : null;
    }

    /** Lista todas as conexões de um tenant, ordenadas por data de criação decrescente. */
    async findManyByTenantId(tenantId: string): Promise<WhatsAppConnectionEntity[]> {
        const rows = await this.prisma.whatsAppConnection.findMany({
            where: { tenantId },
            orderBy: { createdAt: 'desc' },
        });
        return rows.map((r: WhatsAppConnectionRow) => this.toEntity(r));
    }

    /** Retorna a conexão padrão e ativa (`connected`) do tenant, ou `null` se não houver. */
    async findDefaultByTenantId(tenantId: string): Promise<WhatsAppConnectionEntity | null> {
        const row = await this.prisma.whatsAppConnection.findFirst({
            where: { tenantId, isDefault: true, status: WhatsAppConnectionStatus.connected },
        });
        return row ? this.toEntity(row as WhatsAppConnectionRow) : null;
    }

    /**
     * Busca uma conexão ativa pelo phoneNumberId (ID do número na API do Meta).
     * `orderBy updatedAt desc` é defesa contra duplicatas remanescentes entre
     * tenants (número reciclado sem passar por `disconnectOthersByPhoneNumberId`):
     * na dúvida, prioriza a conexão tocada mais recentemente.
     */
    async findByPhoneNumberId(phoneNumberId: string): Promise<WhatsAppConnectionEntity | null> {
        const row = await this.prisma.whatsAppConnection.findFirst({
            where: { phoneNumberId, status: WhatsAppConnectionStatus.connected },
            orderBy: { updatedAt: 'desc' },
        });
        return row ? this.toEntity(row as WhatsAppConnectionRow) : null;
    }

    /** Marca como `disconnected` as conexões `connected` de outros tenants com o mesmo phoneNumberId. */
    async disconnectOthersByPhoneNumberId(
        phoneNumberId: string,
        exceptTenantId: string,
    ): Promise<void> {
        await this.prisma.whatsAppConnection.updateMany({
            where: {
                phoneNumberId,
                tenantId: { not: exceptTenantId },
                status: WhatsAppConnectionStatus.connected,
            },
            data: { status: WhatsAppConnectionStatus.disconnected, updatedAt: new Date() },
        });
    }

    /** Busca uma conexão Evolution pelo nome da instância (usado pelo webhook de estado). */
    async findByEvolutionInstanceName(
        instanceName: string,
    ): Promise<WhatsAppConnectionEntity | null> {
        const row = await this.prisma.whatsAppConnection.findFirst({
            where: { evolutionInstanceName: instanceName },
        });
        return row ? this.toEntity(row as WhatsAppConnectionRow) : null;
    }

    /** Atualiza campos editáveis da conexão (displayName, isDefault). */
    async update(
        id: string,
        data: UpdateWhatsAppConnectionData,
    ): Promise<WhatsAppConnectionEntity> {
        const row = await this.prisma.whatsAppConnection.update({
            where: { id },
            data: {
                ...(data.displayName !== undefined && { displayName: data.displayName }),
                ...(data.isDefault !== undefined && { isDefault: data.isDefault }),
                updatedAt: new Date(),
            },
        });
        return this.toEntity(row as WhatsAppConnectionRow);
    }

    /** Atualiza o access token e opcionalmente o facebookUserId da conexão. */
    async updateToken(id: string, data: UpdateWhatsAppConnectionTokenData): Promise<void> {
        await this.prisma.whatsAppConnection.update({
            where: { id },
            data: {
                accessToken: data.accessToken,
                ...(data.facebookUserId !== undefined && { facebookUserId: data.facebookUserId }),
                updatedAt: new Date(),
            },
        });
    }

    /** Lista todas as conexões associadas a um facebookUserId. */
    async findByFacebookUserId(facebookUserId: string): Promise<WhatsAppConnectionEntity[]> {
        const rows = await this.prisma.whatsAppConnection.findMany({
            where: { facebookUserId },
        });
        return rows.map(r => this.toEntity(r as WhatsAppConnectionRow));
    }

    /** Atualiza o status da conexão (ex: `connected` → `disconnected`). */
    async updateStatus(id: string, data: UpdateWhatsAppConnectionStatusData): Promise<void> {
        await this.prisma.whatsAppConnection.update({
            where: { id },
            data: { status: data.status, updatedAt: new Date() },
        });
    }

    /** Define uma conexão como padrão, removendo o flag das demais (transacional). */
    async setDefault(tenantId: string, connectionId: string): Promise<void> {
        await this.prisma.$transaction([
            this.prisma.whatsAppConnection.updateMany({
                where: { tenantId },
                data: { isDefault: false, updatedAt: new Date() },
            }),
            this.prisma.whatsAppConnection.update({
                where: { id: connectionId, tenantId },
                data: { isDefault: true, updatedAt: new Date() },
            }),
        ]);
    }

    /** Remove permanentemente a conexão. */
    async delete(id: string): Promise<void> {
        await this.prisma.whatsAppConnection.delete({
            where: { id },
        });
    }

    /**
     * Cria ou atualiza pela unique (tenantId, phoneNumberId). Reconexão não duplica.
     * O caminho de update preserva `phoneNumberMasked` e `isDefault` de propósito:
     * os callers do connect passam esses campos zerados, e sobrescrever apagaria o
     * valor já conhecido. Depois do connect, quem escreve `phoneNumberMasked` é o
     * `updateHealth` (metadata da Meta).
     */
    async upsertByTenantAndPhone(
        data: CreateWhatsAppConnectionData,
    ): Promise<WhatsAppConnectionEntity> {
        const row = await this.prisma.whatsAppConnection.upsert({
            where: {
                tenantId_phoneNumberId: {
                    tenantId: data.tenantId,
                    phoneNumberId: data.phoneNumberId,
                },
            },
            create: {
                tenantId: data.tenantId,
                phoneNumberId: data.phoneNumberId,
                whatsAppBusinessAccountId: data.whatsAppBusinessAccountId,
                accessToken: data.accessToken,
                facebookUserId: data.facebookUserId ?? null,
                connectionType: data.connectionType ?? 'coex',
                phoneNumberMasked: data.phoneNumberMasked ?? null,
                displayName: data.displayName ?? null,
                isDefault: data.isDefault ?? false,
                status: data.status,
            },
            update: {
                whatsAppBusinessAccountId: data.whatsAppBusinessAccountId,
                accessToken: data.accessToken,
                ...(data.facebookUserId !== undefined && { facebookUserId: data.facebookUserId }),
                ...(data.connectionType !== undefined && { connectionType: data.connectionType }),
                ...(data.displayName !== undefined && { displayName: data.displayName }),
                status: data.status,
                updatedAt: new Date(),
            },
        });
        return this.toEntity(row as WhatsAppConnectionRow);
    }

    /** Persiste o resultado de um health check / ativação. */
    async updateHealth(id: string, data: UpdateWhatsAppConnectionHealthData): Promise<void> {
        await this.prisma.whatsAppConnection.update({
            where: { id },
            data: {
                ...(data.detectedMode !== undefined && { detectedMode: data.detectedMode }),
                ...(data.twoStepPin !== undefined && { twoStepPin: data.twoStepPin }),
                ...(data.healthBlockers !== undefined && {
                    healthBlockers:
                        data.healthBlockers === null
                            ? Prisma.DbNull
                            : (data.healthBlockers as unknown as Prisma.InputJsonValue),
                }),
                ...(data.canReceive !== undefined && { canReceive: data.canReceive }),
                ...(data.canSendBusinessInitiated !== undefined && {
                    canSendBusinessInitiated: data.canSendBusinessInitiated,
                }),
                ...(data.lastHealthCheckAt !== undefined && {
                    lastHealthCheckAt: data.lastHealthCheckAt,
                }),
                ...(data.phoneNumberMasked !== undefined && {
                    phoneNumberMasked: data.phoneNumberMasked,
                }),
                ...(data.qualityRating !== undefined && { qualityRating: data.qualityRating }),
                ...(data.businessVerificationStatus !== undefined && {
                    businessVerificationStatus: data.businessVerificationStatus,
                }),
                ...(data.messagingLimitTier !== undefined && {
                    messagingLimitTier: data.messagingLimitTier,
                }),
                ...(data.conversationsUsedToday !== undefined && {
                    conversationsUsedToday: data.conversationsUsedToday,
                }),
                ...(data.usageCheckedAt !== undefined && { usageCheckedAt: data.usageCheckedAt }),
                ...(data.evolutionInstanceName !== undefined && {
                    evolutionInstanceName: data.evolutionInstanceName,
                }),
                ...(data.phoneNumberId !== undefined && { phoneNumberId: data.phoneNumberId }),
                ...(data.whatsAppBusinessAccountId !== undefined && {
                    whatsAppBusinessAccountId: data.whatsAppBusinessAccountId,
                }),
                updatedAt: new Date(),
            },
        });
    }

    /** Todas as conexões de um WABA (para webhooks de estado da Meta). */
    async findManyByWabaId(wabaId: string): Promise<WhatsAppConnectionEntity[]> {
        const rows = await this.prisma.whatsAppConnection.findMany({
            where: { whatsAppBusinessAccountId: wabaId },
        });
        return rows.map(r => this.toEntity(r as WhatsAppConnectionRow));
    }

    /** Todas as conexões `connected` de todos os tenants (cron de snapshot diário). */
    async findAllConnected(): Promise<WhatsAppConnectionEntity[]> {
        const rows = await this.prisma.whatsAppConnection.findMany({
            where: { status: WhatsAppConnectionStatus.connected },
        });
        return rows.map(r => this.toEntity(r as WhatsAppConnectionRow));
    }

    private toEntity(row: WhatsAppConnectionRow): WhatsAppConnectionEntity {
        return {
            id: row.id,
            tenantId: row.tenantId,
            phoneNumberId: row.phoneNumberId,
            whatsAppBusinessAccountId: row.whatsAppBusinessAccountId,
            accessToken: row.accessToken,
            accessTokenExpiresAt: row.accessTokenExpiresAt,
            facebookUserId: row.facebookUserId,
            connectionType: row.connectionType as WhatsAppConnectionEntity['connectionType'],
            phoneNumberMasked: row.phoneNumberMasked,
            displayName: row.displayName,
            isDefault: row.isDefault,
            status: row.status as WhatsAppConnectionEntity['status'],
            provider: row.provider as WhatsAppConnectionEntity['provider'],
            evolutionInstanceName: row.evolutionInstanceName,
            detectedMode: row.detectedMode as WhatsAppConnectionEntity['detectedMode'],
            twoStepPin: row.twoStepPin,
            healthBlockers: (row.healthBlockers as WhatsAppBlocker[] | null) ?? null,
            canReceive: row.canReceive,
            canSendBusinessInitiated: row.canSendBusinessInitiated,
            lastHealthCheckAt: row.lastHealthCheckAt,
            qualityRating: row.qualityRating,
            businessVerificationStatus: row.businessVerificationStatus,
            messagingLimitTier: row.messagingLimitTier,
            conversationsUsedToday: row.conversationsUsedToday,
            usageCheckedAt: row.usageCheckedAt,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
        };
    }
}
