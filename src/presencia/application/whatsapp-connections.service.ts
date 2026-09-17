import {
    Injectable,
    BadRequestException,
    InternalServerErrorException,
    Logger,
    NotFoundException,
    Inject,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { MetaWhatsAppClient } from '../infrastructure/channels/whatsapp/meta-whatsapp.client';
import { WhatsAppActivationService } from './whatsapp-activation.service';
import { WhatsAppEvolutionActivationService } from './whatsapp-evolution-activation.service';
import {
    mapMessagingTier,
    mapMessagingUsageTrend,
    mapQualityRating,
    mapQualityRatingTrend,
} from './whatsapp-health.mapper';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';
import type {
    WhatsAppBlocker,
    WhatsAppMessagingTier,
    WhatsAppQualityRating,
    WhatsAppQualityTrend,
} from '../domain/whatsapp-health.types';
import { WhatsAppConnectionStatus, WhatsAppConnectionType } from '@prisma/client';

const META_GRAPH_VERSION = 'v25.0';

export interface CreateConnectionFromEmbeddedSignupDto {
    code: string;
    waba_id: string;
    phone_number_id: string;
    connection_type?: 'coex' | 'embedded_signup' | 'platform_exclusive';
    display_name?: string;
}

export interface CreatePlatformExclusiveConnectionDto {
    waba_id: string;
    phone_number_id: string;
    display_name?: string;
}

export interface RequestPlatformOTPDto {
    phoneNumber: string;
    method: 'SMS' | 'VOICE';
}

export interface VerifyPlatformOTPDto {
    phoneNumber: string;
    code: string;
}

export interface WhatsAppConnectionListItem {
    id: string;
    connectionType: string;
    detectedMode: string;
    phoneNumberMasked: string | null;
    displayName: string | null;
    isDefault: boolean;
    status: string;
    wabaId: string;
    canReceive: boolean;
    canSendBusinessInitiated: boolean;
    blockers: WhatsAppBlocker[];
    lastHealthCheckAt: Date | null;
    qualityRating: WhatsAppQualityRating;
    /** business_verification_status cru da Meta (ex.: 'verified', 'not_verified'). Null se nunca consultado. */
    businessVerificationStatus: string | null;
    messagingTier: WhatsAppMessagingTier | null;
    connectedAt: string;
    /** Entitlement.plan do tenant. Null se o tenant não tem entitlement configurado. */
    planCode: string | null;
    /** AssistantProfile.isActive do perfil padrão do tenant. Null se não há perfil default. */
    botActive: boolean | null;
    qualityRatingTrend: WhatsAppQualityTrend;
    messagingUsageTrendPct: number | null;
}

export interface UpdateConnectionDto {
    displayName?: string | null;
    isDefault?: boolean;
}

@Injectable()
export class WhatsAppConnectionsService {
    private readonly logger = new Logger(WhatsAppConnectionsService.name);

    constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
        private readonly metaClient: MetaWhatsAppClient,
        private readonly activationService: WhatsAppActivationService,
        private readonly evolutionActivation: WhatsAppEvolutionActivationService,
    ) {}

    /**
     * Fluxo Meta Embedded Signup (v25.0) para COEX:
     * 1. Criar/atualizar conexão com status pending_verification
     * 2. Trocar code por access_token via Graph API
     * 3. Persistir token na conexão
     * 4. Delegar ativação (subscribe → health → register) ao WhatsAppActivationService
     */
    async createCoexConnection(
        tenantId: string,
        dto: CreateConnectionFromEmbeddedSignupDto,
    ): Promise<WhatsAppConnectionEntity> {
        const appId = this.config.get<string>('META_APP_ID');
        const appSecret = this.config.get<string>('META_APP_SECRET');
        if (!appId || !appSecret) {
            this.logger.error(
                '[WhatsAppConnectionsService] META_APP_ID ou META_APP_SECRET não configurados',
            );
            throw new InternalServerErrorException('Integração WhatsApp não configurada');
        }

        const existing = await this.connectionRepo.findManyByTenantId(tenantId);
        const isFirst = existing.length === 0;
        const previous = existing.find(c => c.phoneNumberId === dto.phone_number_id) ?? null;

        // Reconexão do mesmo número faz upsert pela unique (tenantId, phoneNumberId).
        const connection = await this.connectionRepo.upsertByTenantAndPhone({
            tenantId,
            phoneNumberId: dto.phone_number_id,
            whatsAppBusinessAccountId: dto.waba_id,
            accessToken: '',
            connectionType:
                (dto.connection_type as WhatsAppConnectionType) ?? WhatsAppConnectionType.coex,
            phoneNumberMasked: null,
            displayName: dto.display_name ?? null,
            isDefault: isFirst,
            status: WhatsAppConnectionStatus.pending_verification,
        });

        const accessToken = await this.metaClient.exchangeCodeForToken(dto.code, appId, appSecret);
        if (!accessToken) {
            if (previous === null) {
                // Linha recém-criada nesta chamada: não há estado anterior para preservar.
                await this.connectionRepo.delete(connection.id);
            } else {
                // Reconexão de um número já existente: restaura o snapshot completo anterior
                // em vez de apagar. O caminho de update do upsert preserva isDefault,
                // phoneNumberMasked e twoStepPin, que não foram tocados aqui.
                await this.connectionRepo.upsertByTenantAndPhone({
                    tenantId,
                    phoneNumberId: previous.phoneNumberId,
                    whatsAppBusinessAccountId: previous.whatsAppBusinessAccountId,
                    accessToken: previous.accessToken,
                    facebookUserId: previous.facebookUserId,
                    connectionType: previous.connectionType,
                    displayName: previous.displayName,
                    status: previous.status,
                });
            }
            throw new BadRequestException('Falha ao autenticar com Meta. Tente reconectar.');
        }

        const facebookUserId = await this.fetchFacebookUserId(accessToken);
        await this.connectionRepo.updateToken(connection.id, { accessToken, facebookUserId });

        // Número pode ter sido usado antes por outro tenant (ex.: piloto/demo
        // encerrado) — sem isso, a linha antiga fica `connected` e o webhook
        // (que resolve o tenant só pelo phoneNumberId) pode seguir entregando
        // mensagens novas pro tenant errado.
        await this.connectionRepo.disconnectOthersByPhoneNumberId(dto.phone_number_id, tenantId);

        return this.activationService.activate(connection, accessToken);
    }

    /**
     * Fluxo Platform Exclusive: registra um número já pertencente ao WABA da plataforma.
     * Não requer OAuth — usa META_SYSTEM_USER_TOKEN diretamente.
     * Usado pelo sandbox e por tenants no modelo de portfólio centralizado após migração.
     */
    async createPlatformExclusiveConnection(
        tenantId: string,
        dto: CreatePlatformExclusiveConnectionDto,
    ): Promise<WhatsAppConnectionEntity> {
        const systemToken = this.config.get<string>('META_SYSTEM_USER_TOKEN');
        if (!systemToken) {
            throw new InternalServerErrorException('META_SYSTEM_USER_TOKEN não configurado');
        }

        const existing = await this.connectionRepo.findManyByTenantId(tenantId);
        const isFirst = existing.length === 0;

        const connection = await this.connectionRepo.upsertByTenantAndPhone({
            tenantId,
            phoneNumberId: dto.phone_number_id,
            whatsAppBusinessAccountId: dto.waba_id,
            accessToken: null,
            connectionType: WhatsAppConnectionType.platform_exclusive,
            phoneNumberMasked: null,
            displayName: dto.display_name ?? null,
            isDefault: isFirst,
            status: WhatsAppConnectionStatus.pending_verification,
        });

        // Mesmo cuidado do fluxo COEX: garante que nenhum outro tenant continue
        // com esse número marcado como `connected`.
        await this.connectionRepo.disconnectOthersByPhoneNumberId(dto.phone_number_id, tenantId);

        return this.activationService.activate(connection, systemToken);
    }

    /**
     * Passo 1 para Portfólio Centralizado: Solicitar OTP para o número que o cliente forneceu.
     * O número será registrado no WABA da plataforma (META_PLATFORM_WABA_ID).
     *
     * @todo Implementar chamada real: POST /{phoneId}/request_code com { code_method: dto.method }.
     * Referência: https://developers.facebook.com/docs/whatsapp/cloud-api/phone-numbers/request-code
     */
    async requestPlatformOTP(_tenantId: string, _dto: RequestPlatformOTPDto): Promise<void> {
        throw new InternalServerErrorException('requestPlatformOTP ainda não implementado');
    }

    /**
     * Passo 2 para Portfólio Centralizado: Verificar código OTP digitado pelo cliente.
     *
     * @todo Implementar: buscar phoneNumberId via GET /{waba_id}/phone_numbers filtrando pelo número,
     * então POST /{phoneId}/verify com { code: dto.code }. Somente após verificação criar a conexão.
     */
    async verifyPlatformOTP(
        _tenantId: string,
        _dto: VerifyPlatformOTPDto,
    ): Promise<WhatsAppConnectionEntity> {
        throw new InternalServerErrorException('verifyPlatformOTP ainda não implementado');
    }

    async list(tenantId: string): Promise<WhatsAppConnectionListItem[]> {
        const [connections, entitlement, defaultProfile] = await Promise.all([
            this.connectionRepo.findManyByTenantId(tenantId),
            this.prisma.entitlement.findUnique({ where: { tenantId } }),
            this.prisma.assistantProfile.findFirst({ where: { tenantId, isDefault: true } }),
        ]);
        const planCode = entitlement?.plan ?? null;
        const botActive = defaultProfile?.isActive ?? null;

        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const snapshots = await this.prisma.whatsAppHealthSnapshot.findMany({
            where: {
                connectionId: { in: connections.map(c => c.id) },
                capturedAt: { lt: startOfToday },
            },
            orderBy: { capturedAt: 'desc' },
        });
        // Ordenado desc: a primeira ocorrência por connectionId já é a mais recente anterior a hoje.
        const latestSnapshotByConnection = new Map<string, (typeof snapshots)[number]>();
        for (const snap of snapshots) {
            if (!latestSnapshotByConnection.has(snap.connectionId)) {
                latestSnapshotByConnection.set(snap.connectionId, snap);
            }
        }

        return connections.map(c => {
            const snapshot = latestSnapshotByConnection.get(c.id) ?? null;
            return {
                id: c.id,
                connectionType: c.connectionType,
                detectedMode: c.detectedMode,
                phoneNumberMasked: c.phoneNumberMasked,
                displayName: c.displayName,
                isDefault: c.isDefault,
                status: c.status,
                wabaId: c.whatsAppBusinessAccountId,
                canReceive: c.canReceive,
                canSendBusinessInitiated: c.canSendBusinessInitiated,
                blockers: c.healthBlockers ?? [],
                lastHealthCheckAt: c.lastHealthCheckAt,
                qualityRating: mapQualityRating(c.qualityRating),
                businessVerificationStatus: c.businessVerificationStatus,
                messagingTier: mapMessagingTier(
                    c.messagingLimitTier,
                    c.conversationsUsedToday ?? 0,
                ),
                connectedAt: c.createdAt.toISOString(),
                planCode,
                botActive,
                qualityRatingTrend: mapQualityRatingTrend(
                    c.qualityRating,
                    snapshot?.qualityRating ?? null,
                ),
                messagingUsageTrendPct: mapMessagingUsageTrend(
                    c.conversationsUsedToday ?? 0,
                    snapshot?.conversationsUsedToday ?? null,
                ),
            };
        });
    }

    async update(
        tenantId: string,
        id: string,
        dto: UpdateConnectionDto,
    ): Promise<WhatsAppConnectionEntity> {
        const conn = await this.connectionRepo.findByTenantAndId(tenantId, id);
        if (!conn) {
            throw new NotFoundException('WhatsApp connection not found');
        }
        if (dto.isDefault === true) {
            await this.connectionRepo.setDefault(tenantId, id);
        }
        return this.connectionRepo.update(id, {
            displayName: dto.displayName,
            ...(dto.isDefault === false && { isDefault: false }),
        });
    }

    async delete(tenantId: string, id: string): Promise<void> {
        const conn = await this.connectionRepo.findByTenantAndId(tenantId, id);
        if (!conn) {
            throw new NotFoundException('WhatsApp connection not found');
        }
        const wasDefault = conn.isDefault;
        const remaining = await this.connectionRepo.findManyByTenantId(tenantId);
        const next = remaining.filter(c => c.id !== id)[0];
        if (conn.provider === 'evolution') {
            await this.evolutionActivation.disconnect(conn);
        }
        await this.connectionRepo.delete(id);
        if (wasDefault && next) {
            await this.connectionRepo.setDefault(tenantId, next.id);
        }
    }

    /** Re-consulta o health na Meta e atualiza o cache (chamado ao abrir a tela). */
    async refresh(tenantId: string, id: string): Promise<WhatsAppConnectionEntity> {
        const conn = await this.connectionRepo.findByTenantAndId(tenantId, id);
        if (!conn) {
            throw new NotFoundException('WhatsApp connection not found');
        }
        return this.activationService.refreshHealth(conn);
    }

    private async fetchFacebookUserId(accessToken: string): Promise<string | null> {
        const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/me?fields=id&access_token=${accessToken}`;
        const res = await fetch(url, { method: 'GET' });
        if (!res.ok) return null;
        const json = (await res.json()) as { id?: string };
        return json.id ?? null;
    }
}
