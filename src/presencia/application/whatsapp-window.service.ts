import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import { normalizePhoneNumber } from '@/shared/utils/phone-normalizer.util';

const WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Checagem reutilizável da janela de 24h de mensagens do WhatsApp
 * Business: só permite mensagem livre (não-template) dentro de 24h da
 * última mensagem recebida de fato do contato. Fora da janela, só
 * template aprovado entrega de verdade (fora disso, a Meta aceita o
 * envio mas a mensagem nunca chega — ver spec de escalação).
 */
@Injectable()
export class WhatsAppWindowService {
    constructor(
        private readonly prisma: PrismaService,
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
    ) {}

    async isWindowOpen(tenantId: string, phoneE164: string): Promise<boolean> {
        const connection = await this.connectionRepo.findDefaultByTenantId(tenantId);
        if (!connection || connection.provider !== 'meta_cloud') return false;

        const normalized = normalizePhoneNumber(phoneE164);
        const contact = await this.prisma.contact.findUnique({
            where: { tenantId_phoneE164: { tenantId, phoneE164: normalized } },
            select: { lastInboundAt: true },
        });
        if (!contact?.lastInboundAt) return false;

        return Date.now() - contact.lastInboundAt.getTime() < WINDOW_MS;
    }
}
