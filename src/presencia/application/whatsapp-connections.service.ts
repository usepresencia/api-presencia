import { Injectable, BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';
import { WhatsAppConnectionStatus } from '@prisma/client';

const META_OAUTH_URL = 'https://graph.facebook.com/v18.0/oauth/access_token';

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
     * Exchanges Meta Embedded Signup code for access token and creates WhatsAppConnection.
     * Sets isDefault true if this is the first connection for the tenant.
     */
    async createFromEmbeddedSignup(
        tenantId: string,
        dto: CreateConnectionFromEmbeddedSignupDto,
    ): Promise<WhatsAppConnectionEntity> {
        const appId = this.config.get<string>('META_APP_ID');
        const appSecret = this.config.get<string>('META_APP_SECRET');
        if (!appId || !appSecret) {
            throw new BadRequestException(
                'META_APP_ID and META_APP_SECRET must be configured for Embedded Signup',
            );
        }

        const accessToken = await this.exchangeCodeForToken(dto.code, appId, appSecret);
        if (!accessToken) {
            throw new BadRequestException('Failed to exchange code for access token');
        }

        const existing = await this.connectionRepo.findManyByTenantId(tenantId);
        const isFirst = existing.length === 0;

        return this.connectionRepo.create({
            tenantId,
            phoneNumberId: dto.phone_number_id,
            whatsAppBusinessAccountId: dto.waba_id,
            accessToken,
            connectionType: dto.connection_type ?? 'embedded_signup',
            phoneNumberMasked: null,
            isDefault: isFirst,
            status: WhatsAppConnectionStatus.connected,
        });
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

    private async exchangeCodeForToken(
        code: string,
        clientId: string,
        clientSecret: string,
    ): Promise<string | null> {
        const params = new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            grant_type: 'authorization_code',
        });
        const url = `${META_OAUTH_URL}?${params.toString()}`;
        const res = await fetch(url, { method: 'GET' });
        if (!res.ok) {
            this.logger.warn(`Meta token exchange failed: ${res.status}`);
            return null;
        }
        const json = (await res.json()) as { access_token?: string };
        return json.access_token ?? null;
    }
}
