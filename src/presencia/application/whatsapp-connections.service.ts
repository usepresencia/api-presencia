import {
    Injectable,
    BadRequestException,
    InternalServerErrorException,
    Logger,
    NotFoundException,
    Inject,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generateAppsecretProof } from '../infrastructure/channels/whatsapp/whatsapp.utils';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';
import { WhatsAppConnectionStatus, WhatsAppConnectionType } from '@prisma/client';

const META_GRAPH_VERSION = 'v25.0';
const META_OAUTH_URL = `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`;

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
    phoneNumberMasked: string | null;
    displayName: string | null;
    isDefault: boolean;
    status: string;
    wabaId: string;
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
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
    ) {}

    /**
     * Fluxo Meta Embedded Signup (v25.0) para COEX:
     * 1. Criar conexão com status pending_verification
     * 2. Trocar code por access_token via Graph API
     * 3. Persistir token na conexão
     * 4. Inscrever app no WABA para receber eventos webhook
     * 5. Atualizar status para connected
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

        const connection = await this.connectionRepo.create({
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

        const accessToken = await this.exchangeCodeForToken(dto.code, appId, appSecret);
        if (!accessToken) {
            await this.connectionRepo.delete(connection.id);
            throw new BadRequestException('Falha ao autenticar com Meta. Tente reconectar.');
        }

        const facebookUserId = await this.fetchFacebookUserId(accessToken);

        await this.connectionRepo.updateToken(connection.id, { accessToken, facebookUserId });

        const subscribed = await this.subscribeToWaba(dto.waba_id, accessToken, appSecret);
        if (subscribed) {
            await this.connectionRepo.updateStatus(connection.id, {
                status: WhatsAppConnectionStatus.connected,
            });
        }

        const updated = await this.connectionRepo.findById(connection.id);
        return updated as WhatsAppConnectionEntity;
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
        const appSecret = this.config.get<string>('META_APP_SECRET');
        const systemToken = this.config.get<string>('META_SYSTEM_USER_TOKEN');
        if (!systemToken) {
            throw new InternalServerErrorException('META_SYSTEM_USER_TOKEN não configurado');
        }

        const existing = await this.connectionRepo.findManyByTenantId(tenantId);
        const isFirst = existing.length === 0;

        const connection = await this.connectionRepo.create({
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

        if (appSecret) {
            const subscribed = await this.subscribeToWaba(dto.waba_id, systemToken, appSecret);
            if (!subscribed) {
                this.logger.warn(
                    `[WhatsAppConnectionsService] Falha ao inscrever WABA ${dto.waba_id} — conexão criada mas pode não receber webhooks`,
                );
            }
        }

        await this.connectionRepo.updateStatus(connection.id, {
            status: WhatsAppConnectionStatus.connected,
        });

        const updated = await this.connectionRepo.findById(connection.id);
        return updated as WhatsAppConnectionEntity;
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
        const connections = await this.connectionRepo.findManyByTenantId(tenantId);
        return connections.map(c => ({
            id: c.id,
            connectionType: c.connectionType,
            phoneNumberMasked: c.phoneNumberMasked,
            displayName: c.displayName,
            isDefault: c.isDefault,
            status: c.status,
            wabaId: c.whatsAppBusinessAccountId,
        }));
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
        await this.connectionRepo.delete(id);
        if (wasDefault && next) {
            await this.connectionRepo.setDefault(tenantId, next.id);
        }
    }

    private async exchangeCodeForToken(
        code: string,
        clientId: string,
        clientSecret: string,
    ): Promise<string | null> {
        const redirectUri = this.config.get<string>('META_REDIRECT_URI') ?? '';
        const params = new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            redirect_uri: redirectUri,
        });
        const url = `${META_OAUTH_URL}?${params.toString()}`;
        const res = await fetch(url, { method: 'GET' });
        if (!res.ok) {
            const body = await res.text().catch(() => '');
            this.logger.error(
                `[WhatsAppConnectionsService] Falha ao trocar code por token: ${res.status} ${body}`,
            );
            return null;
        }
        const json = (await res.json()) as { access_token?: string };
        return json.access_token ?? null;
    }

    private async subscribeToWaba(
        wabaId: string,
        accessToken: string,
        appSecret: string,
    ): Promise<boolean> {
        const proof = generateAppsecretProof(accessToken, appSecret);
        const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${wabaId}/subscribed_apps`;
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ access_token: accessToken, appsecret_proof: proof }),
        });
        return res.ok;
    }

    private async fetchFacebookUserId(accessToken: string): Promise<string | null> {
        const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/me?fields=id&access_token=${accessToken}`;
        const res = await fetch(url, { method: 'GET' });
        if (!res.ok) return null;
        const json = (await res.json()) as { id?: string };
        return json.id ?? null;
    }
}
