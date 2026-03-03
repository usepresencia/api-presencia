import {
    Body,
    Controller,
    Get,
    NotFoundException,
    Param,
    Post,
    Query,
    UseGuards,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantContext } from '@/shared/infrastructure/auth/tenant-context.decorator';
import { PresenciaService } from '../application/presencia.service';
import type { IConversationRepository } from '../domain/conversation.repository.interface';
import type { IMessageRepository } from '../domain/message.repository.interface';
import {
    PostConversationMessageDto,
    PostConversationIdMessageDto,
    type ConversationListItemDto,
    type ConversationDetailDto,
    type MessageDto,
    type ToggleAutoReplyResponseDto,
} from './dto/conversation.dto';
import { MessageChannel } from '../domain/conversation.types';
import type { Conversation } from '../domain/conversation.types';
import { PresenciaWebSocketGateway, toNewMessagePayload } from './websocket.gateway';
import { ChannelProviderRegistry } from '../application/channel-provider.registry';
import { DomainEventEmitterService } from '../application/events/domain-event-emitter.service';
import { splitIntoMessageParts } from '../application/message-splitter.util';

const CHANNEL_WHATSAPP = 'whatsapp' as const;

@Controller('conversation')
@UseGuards(FirebaseAuthGuard)
export class ChatController {
    constructor(
        private readonly presenciaService: PresenciaService,
        @Inject('IConversationRepository')
        private readonly conversationRepo: IConversationRepository,
        @Inject('IMessageRepository')
        private readonly messageRepo: IMessageRepository,
        private readonly wsGateway: PresenciaWebSocketGateway,
        private readonly channelRegistry: ChannelProviderRegistry,
        private readonly domainEventEmitter: DomainEventEmitterService,
    ) {}

    /** Lists conversations for the tenant with last message preview and autoReply state. */
    @Get()
    @UseGuards(TenantIsolationGuard)
    async list(@TenantContext() ctx: { tenantId: string }): Promise<ConversationListItemDto[]> {
        const conversations = await this.conversationRepo.findManyByTenantId(ctx.tenantId);
        const items: ConversationListItemDto[] = [];
        for (const c of conversations) {
            const summary = await this.messageRepo.getLastMessageSummary(c.id);
            items.push({
                id: c.id,
                clientIdentifier: c.clientIdentifier,
                autoReplyEnabled: c.autoReplyEnabled,
                lastMessagePreview: summary.preview,
                lastMessageAt: summary.sentAt?.toISOString() ?? null,
                updatedAt: c.updatedAt.toISOString(),
            });
        }
        return items;
    }

    private async getConversationOrThrow(tenantId: string, id: string): Promise<Conversation> {
        const conv = await this.conversationRepo.findById(id);
        if (!conv || conv.tenantId !== tenantId) {
            throw new NotFoundException('Conversation not found');
        }
        return conv;
    }

    /** Returns a single conversation by id; 404 if not found or not in tenant. */
    @Get(':id')
    @UseGuards(TenantIsolationGuard)
    async getById(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
    ): Promise<ConversationDetailDto> {
        const conv = await this.getConversationOrThrow(ctx.tenantId, id);
        return {
            id: conv.id,
            tenantId: conv.tenantId,
            clientIdentifier: conv.clientIdentifier,
            autoReplyEnabled: conv.autoReplyEnabled,
            createdAt: conv.createdAt.toISOString(),
            updatedAt: conv.updatedAt.toISOString(),
        };
    }

    /** Returns messages for a conversation (paginated); 404 if conversation not found or not in tenant. */
    @Get(':id/messages')
    @UseGuards(TenantIsolationGuard)
    async getMessages(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
        @Query('limit') limit?: string,
        @Query('before') before?: string,
    ): Promise<MessageDto[]> {
        await this.getConversationOrThrow(ctx.tenantId, id);
        const messages = await this.messageRepo.findManyByConversationId(id, {
            limit: limit ? parseInt(limit, 10) : 50,
            before,
        });
        return messages.map(m => ({
            id: m.id,
            conversationId: m.conversationId,
            sender: m.sender,
            channel: m.channel,
            contentText: m.contentText,
            contentImageUrl: m.contentImageUrl,
            contentAudioUrl: m.contentAudioUrl,
            createdAt: m.createdAt.toISOString(),
        }));
    }

    /** Sends a message in the current user's conversation; creates conversation if needed; returns Presencia reply if autoReply on. */
    @Post('message')
    @UseGuards(TenantIsolationGuard)
    async postMessage(
        @TenantContext() ctx: { tenantId: string; userId: string },
        @Body() dto: PostConversationMessageDto,
    ): Promise<{ contentText: string }> {
        const channel: MessageChannel = 'app';
        const conversation = await this.conversationRepo.findOrCreate(ctx.tenantId, ctx.userId);
        const clientMsg = await this.messageRepo.create(conversation.id, {
            sender: 'client',
            channel,
            contentText: dto.contentText,
            contentImageUrl: dto.contentImageUrl,
            contentAudioUrl: dto.contentAudioUrl,
        });
        this.domainEventEmitter.emit({
            type: 'MESSAGE_INBOUND',
            tenantId: ctx.tenantId,
            contactId: conversation.contactId ?? undefined,
            conversationId: conversation.id,
            occurredAt: new Date(),
            payload: {
                contentLength: (dto.contentText ?? '').length,
                channel: 'app',
            },
            source: 'APP',
        });
        this.wsGateway.emitNewMessage(
            ctx.tenantId,
            toNewMessagePayload(conversation.id, clientMsg),
        );
        let responseText = '';
        if (conversation.autoReplyEnabled) {
            responseText = await this.presenciaService.processMessage({
                tenantId: ctx.tenantId,
                conversationId: conversation.id,
                clientIdentifier: ctx.userId,
                channel,
                contentText: dto.contentText,
                contentImageUrl: dto.contentImageUrl,
                contentAudioUrl: dto.contentAudioUrl,
            });
            const parts = splitIntoMessageParts(responseText);
            const effectiveParts = parts.length > 0 ? parts : responseText ? [responseText] : [];

            for (const part of effectiveParts) {
                const presenciaMsg = await this.messageRepo.create(conversation.id, {
                    sender: 'presencia',
                    channel,
                    contentText: part,
                });
                this.wsGateway.emitNewMessage(
                    ctx.tenantId,
                    toNewMessagePayload(conversation.id, presenciaMsg),
                );
                this.domainEventEmitter.emit({
                    type: 'MESSAGE_OUTBOUND_AI',
                    tenantId: ctx.tenantId,
                    conversationId: conversation.id,
                    contactId: conversation.contactId ?? undefined,
                    occurredAt: new Date(),
                    payload: { intent: 'unknown', contentLength: part.length },
                    source: 'PRESENCIA',
                });
            }
        }
        return { contentText: responseText };
    }

    /** Sends a message to a specific conversation; Presencia replies if from client and autoReply on. When conversation channel is whatsapp, delivers to WhatsApp. */
    @Post(':id/message')
    @UseGuards(TenantIsolationGuard)
    async postConversationMessage(
        @TenantContext() ctx: { tenantId: string; userId: string; role: string },
        @Param('id') id: string,
        @Body() dto: PostConversationIdMessageDto,
    ): Promise<{ contentText: string }> {
        const conv = await this.getConversationOrThrow(ctx.tenantId, id);
        const channel = conv.channel;
        const fromProfessional = dto.fromProfessional === true;
        const sender = fromProfessional ? 'professional' : 'client';
        const userMsg = await this.messageRepo.create(id, {
            sender,
            channel,
            contentText: dto.contentText,
            contentImageUrl: dto.contentImageUrl,
            contentAudioUrl: dto.contentAudioUrl,
        });
        if (!fromProfessional) {
            this.domainEventEmitter.emit({
                type: 'MESSAGE_INBOUND',
                tenantId: ctx.tenantId,
                contactId: conv.contactId ?? undefined,
                conversationId: id,
                occurredAt: new Date(),
                payload: {
                    contentLength: (dto.contentText ?? '').length,
                    channel: conv.channel,
                },
                source: 'APP',
            });
        }
        if (channel === CHANNEL_WHATSAPP) {
            const provider = this.channelRegistry.get(CHANNEL_WHATSAPP);
            if (provider) {
                await provider.sendMessage({
                    tenantId: ctx.tenantId,
                    clientIdentifier: conv.clientIdentifier,
                    content: dto.contentText,
                });
            }
        }
        this.wsGateway.emitNewMessage(ctx.tenantId, toNewMessagePayload(id, userMsg));
        let responseText = '';
        if (!fromProfessional && conv.autoReplyEnabled) {
            responseText = await this.presenciaService.processMessage({
                tenantId: ctx.tenantId,
                conversationId: id,
                clientIdentifier: conv.clientIdentifier,
                channel,
                contentText: dto.contentText,
                contentImageUrl: dto.contentImageUrl,
                contentAudioUrl: dto.contentAudioUrl,
            });
            const parts = splitIntoMessageParts(responseText);
            const effectiveParts = parts.length > 0 ? parts : responseText ? [responseText] : [];

            for (const part of effectiveParts) {
                const presenciaMsg = await this.messageRepo.create(id, {
                    sender: 'presencia',
                    channel,
                    contentText: part,
                });
                if (channel === CHANNEL_WHATSAPP) {
                    const provider = this.channelRegistry.get(CHANNEL_WHATSAPP);
                    if (provider) {
                        await provider.sendMessage({
                            tenantId: ctx.tenantId,
                            clientIdentifier: conv.clientIdentifier,
                            content: part,
                        });
                    }
                }
                this.wsGateway.emitNewMessage(ctx.tenantId, toNewMessagePayload(id, presenciaMsg));
                this.domainEventEmitter.emit({
                    type: 'MESSAGE_OUTBOUND_AI',
                    tenantId: ctx.tenantId,
                    conversationId: id,
                    contactId: conv.contactId ?? undefined,
                    occurredAt: new Date(),
                    payload: { intent: 'unknown', contentLength: part.length },
                    source: 'PRESENCIA',
                });
            }
        }
        return { contentText: responseText };
    }

    /** Toggles auto-reply for a conversation; 404 if conversation not found or not in tenant. */
    @Post(':id/toggle-auto-reply')
    @UseGuards(TenantIsolationGuard)
    async toggleAutoReply(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
    ): Promise<ToggleAutoReplyResponseDto> {
        const conv = await this.getConversationOrThrow(ctx.tenantId, id);
        const newValue = !conv.autoReplyEnabled;
        await this.conversationRepo.updateAutoReply(id, newValue);
        return { autoReplyEnabled: newValue };
    }
}
