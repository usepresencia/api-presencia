import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IConversationRepository } from '../../domain/conversation.repository.interface';
import type { Conversation } from '../../domain/conversation.types';

type ConversationRow = {
    id: string;
    tenantId: string;
    clientIdentifier: string;
    contactId: string | null;
    channel: string;
    autoReplyEnabled: boolean;
    createdAt: Date;
    updatedAt: Date;
};

@Injectable()
export class ConversationPrismaRepository implements IConversationRepository {
    constructor(private readonly prisma: PrismaService) {}

    /** @param tenantId - Tenant id. @param clientIdentifier - Client id (e.g. userId or phone). @returns Existing or newly created conversation. */
    async findOrCreate(tenantId: string, clientIdentifier: string): Promise<Conversation> {
        const existing = await this.prisma.conversation.findUnique({
            where: { tenantId_clientIdentifier: { tenantId, clientIdentifier } },
        });
        if (existing) {
            return this.toConversation(existing as ConversationRow);
        }
        const created = await this.prisma.conversation.create({
            data: { tenantId, clientIdentifier, channel: 'app' },
        });
        return this.toConversation(created as ConversationRow);
    }

    /** @param id - Conversation id. @returns Conversation or null. */
    async findById(id: string): Promise<Conversation | null> {
        const c = await this.prisma.conversation.findUnique({
            where: { id },
        });
        return c ? this.toConversation(c as ConversationRow) : null;
    }

    /** @param tenantId - Tenant id. @returns Conversations ordered by updatedAt desc. */
    async findManyByTenantId(tenantId: string): Promise<Conversation[]> {
        const list = await this.prisma.conversation.findMany({
            where: { tenantId },
            orderBy: { updatedAt: 'desc' },
        });
        return list.map(c => this.toConversation(c as ConversationRow));
    }

    /** @param id - Conversation id. @param autoReplyEnabled - New value. */
    async updateAutoReply(id: string, autoReplyEnabled: boolean): Promise<void> {
        await this.prisma.conversation.update({
            where: { id },
            data: { autoReplyEnabled, updatedAt: new Date() },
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
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
        };
    }
}
