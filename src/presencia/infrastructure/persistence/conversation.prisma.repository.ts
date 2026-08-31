import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IConversationRepository } from '../../domain/conversation.repository.interface';
import type { Conversation, MessageChannel } from '../../domain/conversation.types';
import { normalizePhoneNumber } from '@/shared/utils/phone-normalizer.util';

type ConversationRow = {
    id: string;
    tenantId: string;
    clientIdentifier: string;
    contactId: string | null;
    channel: string;
    autoReplyEnabled: boolean;
    presenciaEnabled: boolean;
    createdAt: Date;
    updatedAt: Date;
};

@Injectable()
export class ConversationPrismaRepository implements IConversationRepository {
    constructor(private readonly prisma: PrismaService) {}

    /** @param tenantId - Tenant id. @param clientIdentifier - Client id (e.g. userId or phone). @returns Existing or newly created conversation (channel: app). */
    async findOrCreate(tenantId: string, clientIdentifier: string): Promise<Conversation> {
        return this.findOrCreateByChannel(tenantId, clientIdentifier, 'app');
    }

    /** @param tenantId - Tenant id. @param clientIdentifier - Client id (e.g. userId or phone). @param channel - Channel to set on creation. @returns Existing or newly created conversation. */
    async findOrCreateByChannel(
        tenantId: string,
        clientIdentifier: string,
        channel: MessageChannel,
    ): Promise<Conversation> {
        // Normalizar clientIdentifier se parecer um número de telefone (WhatsApp)
        const normalizedIdentifier =
            channel === 'whatsapp' ? normalizePhoneNumber(clientIdentifier) : clientIdentifier;

        const row = await this.prisma.conversation.upsert({
            where: {
                tenantId_clientIdentifier: { tenantId, clientIdentifier: normalizedIdentifier },
            },
            create: { tenantId, clientIdentifier: normalizedIdentifier, channel },
            update: {},
        });
        return this.toConversation(row as ConversationRow);
    }

    /** @param id - Conversation id. @returns Conversation or null (excluí soft-deletadas). */
    async findById(id: string): Promise<Conversation | null> {
        const c = await this.prisma.conversation.findFirst({
            where: { id, deletedAt: null },
        });
        return c ? this.toConversation(c as ConversationRow) : null;
    }

    /**
     * @param tenantId - Tenant id.
     * @returns Conversations ordered by updatedAt desc (excluí soft-deletadas).
     * `id` como segundo critério: conversas antigas nunca mais tocadas costumam
     * empatar em updatedAt (== createdAt), e sem desempate o Postgres não
     * garante ordem estável pra elas entre execuções da mesma query.
     */
    async findManyByTenantId(tenantId: string): Promise<Conversation[]> {
        const list = await this.prisma.conversation.findMany({
            where: { tenantId, deletedAt: null },
            orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        });
        return list.map(c => this.toConversation(c as ConversationRow));
    }

    /**
     * @param id - Conversation id. @param autoReplyEnabled - New value.
     * Não toca updatedAt — ativar/desativar auto-reply não é atividade de
     * mensagem, não deve mudar a posição da conversa na lista.
     */
    async updateAutoReply(id: string, autoReplyEnabled: boolean): Promise<void> {
        await this.prisma.conversation.update({
            where: { id },
            data: { autoReplyEnabled },
        });
    }

    /**
     * @param id - Conversation id. @param presenciaEnabled - New value.
     * Não toca updatedAt — mesmo motivo do updateAutoReply.
     */
    async updatePresenciaEnabled(id: string, presenciaEnabled: boolean): Promise<void> {
        await this.prisma.conversation.update({
            where: { id },
            data: { presenciaEnabled },
        });
    }

    /** @param id - Conversation id. Soft-delete (deletedAt = now). */
    async softDelete(id: string): Promise<void> {
        await this.prisma.conversation.update({
            where: { id },
            data: { deletedAt: new Date() },
        });
    }

    private toConversation(c: ConversationRow): Conversation {
        return {
            id: c.id,
            tenantId: c.tenantId,
            clientIdentifier: c.clientIdentifier,
            contactId: c.contactId ?? undefined,
            channel: c.channel as Conversation['channel'],
            autoReplyEnabled: c.autoReplyEnabled,
            presenciaEnabled: c.presenciaEnabled,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
        };
    }
}
