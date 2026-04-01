import {
    Injectable,
    BadRequestException,
    InternalServerErrorException,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { createHmac } from 'crypto';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';
import { WhatsAppConnectionStatus } from '@prisma/client';

const META_GRAPH_VERSION = 'v25.0';
const META_OAUTH_URL = `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`;

export interface CreateConnectionFromEmbeddedSignupDto {
    code: string;
    waba_id: string;
    phone_number_id: string;
    connection_type?: 'coex' | 'embedded_signup';
}

export interface WhatsAppConnectionListItem {
    id: string;
    connectionType: string;
    phoneNumberMasked: string | null;
    displayName: string | null;
    isDefault: boolean;
    status: string;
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
     * Fluxo Meta Embedded Signup (v25.0):
     * 1. Criar conexão com status pending_verification
     * 2. Trocar code por access_token via Graph API
     * 3. Persistir token na conexão
     * 4. Inscrever app no WABA para receber eventos webhook
     * 5. Atualizar status para connected
     */
    async createFromEmbeddedSignup(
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

        // Passo 1: criar com pending_verification — só confirma connected após subscription
        const connection = await this.connectionRepo.create({
            tenantId,
            phoneNumberId: dto.phone_number_id,
            whatsAppBusinessAccountId: dto.waba_id,
            accessToken: '',
            connectionType: dto.connection_type ?? 'embedded_signup',
            phoneNumberMasked: null,
            isDefault: isFirst,
            status: WhatsAppConnectionStatus.pending_verification,
        });

        // Passo 2: trocar code por access_token
        const accessToken = await this.exchangeCodeForToken(dto.code, appId, appSecret);
        if (!accessToken) {
            await this.connectionRepo.delete(connection.id);
            throw new BadRequestException('Falha ao autenticar com Meta. Tente reconectar.');
        }

        // Passo 2b: obter facebook_user_id do usuário que autorizou (para callbacks de compliance)
        const facebookUserId = await this.fetchFacebookUserId(accessToken);

        // Passo 3: persistir token e facebookUserId juntos
        await this.connectionRepo.updateToken(connection.id, { accessToken, facebookUserId });

        // Passo 4: inscrever app no WABA para receber eventos webhook
        const subscribed = await this.subscribeToWaba(dto.waba_id, accessToken, appSecret);
        if (subscribed) {
            // Passo 5: confirmar conexão ativa
            await this.connectionRepo.updateStatus(connection.id, {
                status: WhatsAppConnectionStatus.connected,
            });
        } else {
            this.logger.warn(
                `[WhatsAppConnectionsService] WABA subscription falhou para ${dto.waba_id} — status permanece pending_verification`,
            );
        }

        const updated = await this.connectionRepo.findById(connection.id);
        return updated as WhatsAppConnectionEntity;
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

    async setDefault(tenantId: string, id: string): Promise<WhatsAppConnectionEntity> {
        const conn = await this.connectionRepo.findByTenantAndId(tenantId, id);
        if (!conn) {
            throw new NotFoundException('WhatsApp connection not found');
        }
        await this.connectionRepo.setDefault(tenantId, id);
        const updated = await this.connectionRepo.findById(id);
        if (!updated) throw new NotFoundException('WhatsApp connection not found');
        return updated;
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

    /**
     * Troca o código do Embedded Signup por um access_token via Graph API v25.0.
     * Conforme doc Meta: GET /oauth/access_token sem grant_type.
     */
    private async exchangeCodeForToken(
        code: string,
        clientId: string,
        clientSecret: string,
    ): Promise<string | null> {
        const params = new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            code,
        });
        const url = `${META_OAUTH_URL}?${params.toString()}`;
        const res = await fetch(url, { method: 'GET' });
        if (!res.ok) {
            this.logger.warn(
                `[WhatsAppConnectionsService] Meta token exchange falhou: ${res.status}`,
            );
            return null;
        }
        const json = (await res.json()) as { access_token?: string };
        return json.access_token ?? null;
    }

    /**
     * Inscreve o app no WABA para receber eventos webhook.
     * Conforme doc Meta: POST /{waba_id}/subscribed_apps com appsecret_proof.
     */
    private async subscribeToWaba(
        wabaId: string,
        accessToken: string,
        appSecret: string,
    ): Promise<boolean> {
        const proof = this.generateAppsecretProof(accessToken, appSecret);
        const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${wabaId}/subscribed_apps`;
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                access_token: accessToken,
                appsecret_proof: proof,
            }),
        });
        if (!res.ok) {
            const text = await res.text();
            this.logger.error(
                `[WhatsAppConnectionsService] subscribeToWaba falhou para ${wabaId}: ${res.status} ${text}`,
            );
            return false;
        }
        return true;
    }

    /**
     * Obtém o facebook_user_id do usuário que autorizou o Embedded Signup.
     * Usado para mapear callbacks de data-deletion e deauthorize da Meta.
     * Falha silenciosa — não bloqueia a criação da conexão.
     */
    private async fetchFacebookUserId(accessToken: string): Promise<string | null> {
        const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/me?fields=id&access_token=${accessToken}`;
        const res = await fetch(url, { method: 'GET' });
        if (!res.ok) {
            this.logger.warn(
                '[WhatsAppConnectionsService] Não foi possível obter facebook_user_id',
            );
            return null;
        }
        const json = (await res.json()) as { id?: string };
        return json.id ?? null;
    }

    /**
     * Gera appsecret_proof: HMAC-SHA256(access_token, app_secret) em hex.
     * Requerido pela Meta para chamadas server-side à Graph API.
     */
    private generateAppsecretProof(accessToken: string, appSecret: string): string {
        return createHmac('sha256', appSecret).update(accessToken).digest('hex');
    }
}
