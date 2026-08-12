import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IMessageRepository } from '../../domain/message.repository.interface';
import type { Message, MessageInput } from '../../domain/conversation.types';

type MessageRow = {
    id: string;
    conversationId: string;
    sender: string;
    channel: string;
    contentText: string;
    contentImageUrl: string | null;
    contentAudioUrl: string | null;
    metadata: unknown;
    createdAt: Date;
};

@Injectable()
export class MessagePrismaRepository implements IMessageRepository {
    constructor(private readonly prisma: PrismaService) {}

    /** @param conversationId - Conversation id. @param input - Sender, channel, content. @returns Created message. */
    async create(conversationId: string, input: MessageInput): Promise<Message> {
        const metadataValue: unknown = input.metadata ?? undefined;
        const created = await this.prisma.message.create({
            data: {
                conversationId,
                sender: input.sender,
                channel: input.channel,
                contentText: input.contentText,
                contentImageUrl: input.contentImageUrl ?? undefined,
                contentAudioUrl: input.contentAudioUrl ?? undefined,
                metadata: metadataValue as object | undefined,
            },
        });
        return this.toMessage(created as MessageRow);
    }

    /** @param conversationId - Conversation id. @param options - limit, optional before cursor. @returns Messages (oldest first in result). */
    async findManyByConversationId(
        conversationId: string,
        options?: { limit?: number; before?: string },
    ): Promise<Message[]> {
        const limit = options?.limit ?? 50;
        const cursor = options?.before ? { id: options.before } : undefined;
        const list = await this.prisma.message.findMany({
            where: { conversationId },
            orderBy: { createdAt: 'desc' },
            take: limit,
            ...(cursor && { cursor, skip: 1 }),
        });
        return list.reverse().map((m: MessageRow) => this.toMessage(m));
    }

    /** @param conversationId - Conversation id. @returns Truncated contentText of last message or null. */
    async getLastMessagePreview(conversationId: string): Promise<string | null> {
        const summary = await this.getLastMessageSummary(conversationId);
        return summary.preview;
    }

    async getLastMessageSummary(
        conversationId: string,
    ): Promise<{ preview: string | null; sentAt: Date | null }> {
        const last = await this.prisma.message.findFirst({
            where: { conversationId },
            orderBy: { createdAt: 'desc' },
            select: { contentText: true, createdAt: true },
        });
        if (!last) return { preview: null, sentAt: null };
        const text = last.contentText;
        return {
            preview: text.length > 100 ? text.slice(0, 97) + '...' : text,
            sentAt: last.createdAt,
        };
    }

    async findByConversationIdAndExternalId(
        conversationId: string,
        externalId: string,
    ): Promise<Message | null> {
        const found = await this.prisma.message.findFirst({
            where: {
                conversationId,
                metadata: { path: ['externalId'], equals: externalId },
            },
        });
        return found ? this.toMessage(found as MessageRow) : null;
    }

    async findById(id: string): Promise<Message | null> {
        const found = await this.prisma.message.findUnique({ where: { id } });
        return found ? this.toMessage(found as MessageRow) : null;
    }

    private toMessage(m: MessageRow): Message {
        return {
            id: m.id,
            conversationId: m.conversationId,
            sender: m.sender as Message['sender'],
            channel: m.channel as Message['channel'],
            contentText: m.contentText,
            contentImageUrl: m.contentImageUrl ?? undefined,
            contentAudioUrl: m.contentAudioUrl ?? undefined,
            metadata: (m.metadata as Record<string, unknown>) ?? undefined,
            createdAt: m.createdAt,
        };
    }
}
