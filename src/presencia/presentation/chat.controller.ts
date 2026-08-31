import {
    Body,
    Controller,
    Delete,
    Get,
    Logger,
    NotFoundException,
    Param,
    Post,
    Query,
    UnprocessableEntityException,
    UseGuards,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { TenantContext } from '@/shared/infrastructure/auth/tenant-context.decorator';
import { PresenciaService } from '../application/presencia.service';
import type { IConversationRepository } from '../domain/conversation.repository.interface';
import type { IConversationStateRepository } from '../domain/conversation-state.types';
import type { IMessageRepository } from '../domain/message.repository.interface';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import {
    PostConversationMessageDto,
    PostConversationIdMessageDto,
    StartSandboxConversationDto,
    type ConversationListItemDto,
    type ConversationDetailDto,
    type MessageDto,
    type ToggleAutoReplyResponseDto,
} from './dto/conversation.dto';
import { MessageChannel } from '../domain/conversation.types';
import type { Conversation, MessageInput } from '../domain/conversation.types';
import { PresenciaWebSocketGateway, toNewMessagePayload } from './websocket.gateway';
import { ChannelProviderRegistry } from '../application/channel-provider.registry';
import { DomainEventEmitterService } from '../application/events/domain-event-emitter.service';
import { splitIntoResponseBubbles } from '../application/message-splitter.util';

const CHANNEL_WHATSAPP = 'whatsapp' as const;

@Controller('conversation')
@UseGuards(FirebaseAuthGuard)
export class ChatController {
    private readonly logger = new Logger(ChatController.name);

    constructor(
        private readonly presenciaService: PresenciaService,
        @Inject('IConversationRepository')
        private readonly conversationRepo: IConversationRepository,
        @Inject('IConversationStateRepository')
        private readonly conversationStateRepo: IConversationStateRepository,
        @Inject('IMessageRepository')
        private readonly messageRepo: IMessageRepository,
        private readonly wsGateway: PresenciaWebSocketGateway,
        private readonly channelRegistry: ChannelProviderRegistry,
        private readonly domainEventEmitter: DomainEventEmitterService,
        private readonly prisma: PrismaService,
        @Inject('IWhatsAppConnectionRepository')
        private readonly whatsappConnectionRepo: IWhatsAppConnectionRepository,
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
                presenciaEnabled: c.presenciaEnabled,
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

    /**
     * Janela de 24h da Cloud API oficial: expira 24h após a última mensagem
     * recebida de fato pelo webhook (contact.lastInboundAt). Nulo quando a
     * regra não se aplica (canal não whatsapp ou provedor não oficial).
     */
    private async resolveWindowExpiresAt(
        tenantId: string,
        conv: Conversation,
    ): Promise<Date | null> {
        if (conv.channel !== CHANNEL_WHATSAPP) return null;
        const connection = await this.whatsappConnectionRepo.findDefaultByTenantId(tenantId);
        if (!connection || connection.provider !== 'meta_cloud') return null;
        if (!conv.contactId) return new Date(0);
        const contact = await this.prisma.contact.findUnique({
            where: { id: conv.contactId },
            select: { lastInboundAt: true },
        });
        if (!contact?.lastInboundAt) return new Date(0);
        return new Date(contact.lastInboundAt.getTime() + 24 * 60 * 60 * 1000);
    }

    /** Returns a single conversation by id; 404 if not found or not in tenant. */
    @Get(':id')
    @UseGuards(TenantIsolationGuard)
    async getById(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
    ): Promise<ConversationDetailDto> {
        const conv = await this.getConversationOrThrow(ctx.tenantId, id);
        const windowExpiresAt = await this.resolveWindowExpiresAt(ctx.tenantId, conv);
        const activeEscalation = await this.prisma.escalationLog.findFirst({
            where: { conversationId: id, resolvedAt: null },
            orderBy: { createdAt: 'desc' },
            select: { id: true },
        });
        const state = await this.conversationStateRepo.findByConversationId(id);
        const pendingData = (state?.pendingData as Record<string, unknown> | null) ?? {};
        return {
            id: conv.id,
            tenantId: conv.tenantId,
            clientIdentifier: conv.clientIdentifier,
            autoReplyEnabled: conv.autoReplyEnabled,
            presenciaEnabled: conv.presenciaEnabled,
            createdAt: conv.createdAt.toISOString(),
            updatedAt: conv.updatedAt.toISOString(),
            windowExpiresAt: windowExpiresAt ? windowExpiresAt.toISOString() : null,
            activeEscalationId: activeEscalation?.id ?? null,
            escalationReplied: pendingData.escalationReplied === true,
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

        const dtos: MessageDto[] = [];
        for (const m of messages) {
            const replyToExternalId = (m.metadata as { replyToExternalId?: string } | undefined)
                ?.replyToExternalId;
            let replyTo: MessageDto['replyTo'];
            if (replyToExternalId) {
                const quoted = await this.messageRepo.findByConversationIdAndExternalId(
                    id,
                    replyToExternalId,
                );
                if (quoted) {
                    replyTo = {
                        messageId: quoted.id,
                        senderLabel: quoted.sender,
                        preview:
                            quoted.contentText.length > 80
                                ? `${quoted.contentText.slice(0, 80)}...`
                                : quoted.contentText,
                    };
                }
            }
            dtos.push({
                id: m.id,
                conversationId: m.conversationId,
                sender: m.sender,
                channel: m.channel,
                contentText: m.contentText,
                contentImageUrl: m.contentImageUrl,
                contentAudioUrl: m.contentAudioUrl,
                createdAt: m.createdAt.toISOString(),
                replyTo,
            });
        }
        return dtos;
    }

    /** Sends a message in the current user's conversation; creates conversation if needed; returns Presencia reply if autoReply on. */
    @Post('message')
    @UseGuards(TenantIsolationGuard)
    async postMessage(
        @TenantContext() ctx: { tenantId: string; userId: string },
        @Body() dto: PostConversationMessageDto,
    ): Promise<{ contentText: string }> {
        try {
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
            const responseText = await this.presenciaService.handleIncomingMessage({
                tenantId: ctx.tenantId,
                conversationId: conversation.id,
                clientIdentifier: ctx.userId,
                channel,
                contentText: dto.contentText,
                contentImageUrl: dto.contentImageUrl,
                contentAudioUrl: dto.contentAudioUrl,
                autoReplyEnabled: conversation.autoReplyEnabled,
                presenciaEnabled: conversation.presenciaEnabled,
            });
            {
                const bubbles = splitIntoResponseBubbles(responseText);
                const effectiveBubbles =
                    bubbles.length > 0 ? bubbles : responseText ? [{ content: responseText }] : [];

                for (const bubble of effectiveBubbles) {
                    const presenciaMsg = await this.messageRepo.create(conversation.id, {
                        sender: 'presencia',
                        channel,
                        contentText: bubble.content,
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
                        payload: { intent: 'unknown', contentLength: bubble.content.length },
                        source: 'PRESENCIA',
                    });
                }
            }
            return { contentText: responseText };
        } catch (error) {
            this.logger.error(
                `[MESSAGE_PROCESSING_ERROR]: Failed to process message: ${
                    error instanceof Error ? error.message : String(error)
                }`,
                error instanceof Error ? error.stack : undefined,
            );
            return {
                contentText:
                    'Desculpe, tivemos um problema técnico momentâneo. Por favor, tente novamente.',
            };
        }
    }

    /** Sends a message to a specific conversation; Presencia replies if from client and autoReply on. When conversation channel is whatsapp, delivers to WhatsApp. */
    @Post(':id/message')
    @UseGuards(TenantIsolationGuard)
    async postConversationMessage(
        @TenantContext() ctx: { tenantId: string; userId: string; role: string },
        @Param('id') id: string,
        @Body() dto: PostConversationIdMessageDto,
    ): Promise<{ contentText: string }> {
        // Bolha da IA em processamento no momento de uma falha de envio (log de erro abaixo) —
        // declarada fora do try pra permanecer acessível no catch.
        let bubbleContentAtFailure: string | undefined;
        try {
            const conv = await this.getConversationOrThrow(ctx.tenantId, id);
            const channel = conv.channel;
            const fromProfessional = dto.fromProfessional === true;
            const sender = fromProfessional ? 'professional' : 'client';
            const isEscalated = conv.autoReplyEnabled && conv.presenciaEnabled === false;
            const messageInput: MessageInput = {
                sender,
                channel,
                contentText: dto.contentText,
                contentImageUrl: dto.contentImageUrl,
                contentAudioUrl: dto.contentAudioUrl,
            };

            let userMsg;
            if (fromProfessional && channel === CHANNEL_WHATSAPP) {
                const windowExpiresAt = await this.resolveWindowExpiresAt(ctx.tenantId, conv);
                if (windowExpiresAt !== null && windowExpiresAt < new Date() && !dto.templateName) {
                    throw new UnprocessableEntityException(
                        'A janela de 24h desta conversa expirou. Envie um template aprovado para reabrir o atendimento.',
                    );
                }
                let replyToExternalId: string | undefined;
                if (dto.replyToMessageId) {
                    const quoted = await this.messageRepo.findById(dto.replyToMessageId);
                    // M1: findById não filtra por conversa/tenant — sem essa checagem, um
                    // profissional poderia citar (e vazar o wamid de) uma mensagem de outra
                    // conversa/tenant. Se não pertencer a esta conversa, trata como "não
                    // encontrada" (mesma degradação graciosa já usada quando quoted é null).
                    const belongsToThisConversation = quoted?.conversationId === id;
                    replyToExternalId = belongsToThisConversation
                        ? (quoted?.metadata as { externalId?: string } | undefined)?.externalId
                        : undefined;
                }
                let externalId: string | null = null;
                const provider = this.channelRegistry.get(CHANNEL_WHATSAPP);
                if (provider) {
                    // Enviar fisicamente primeiro, pra capturar o wamid retornado e permitir
                    // que a própria mensagem do profissional seja citável depois (mesmo padrão
                    // já usado nas respostas da IA).
                    const sendResult = await provider.sendMessage({
                        tenantId: ctx.tenantId,
                        clientIdentifier: conv.clientIdentifier,
                        content: dto.contentText,
                        templateName: dto.templateName,
                        templateLanguage: dto.templateLanguage,
                        replyToExternalId,
                    });
                    externalId = sendResult.messageId ?? null;
                }
                userMsg = await this.messageRepo.create(id, {
                    ...messageInput,
                    metadata: {
                        externalId: externalId ?? undefined,
                        replyToExternalId,
                    },
                });
            } else {
                userMsg = await this.messageRepo.create(id, messageInput);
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
            }

            // Setar apenas após a mensagem estar de fato persistida (e, no caso do
            // WhatsApp, já enviada fisicamente) — antes disso, qualquer exceção (janela
            // de 24h expirada, falha do provider, etc.) deixaria escalationReplied=true
            // gravado mesmo sem nenhuma mensagem real ter saído.
            //
            // Fail-open: nesse ponto a mensagem do profissional já foi enviada/persistida —
            // se essa escrita de bastidor falhar, não pode propagar pro catch externo (que
            // devolveria "erro técnico" pro profissional, que provavelmente reenviaria e
            // duplicaria a mensagem pro cliente). Mesmo padrão de
            // ConversationStateManagerService.markEscalated: loga e segue.
            if (fromProfessional && isEscalated) {
                try {
                    const state = await this.conversationStateRepo.findByConversationId(id);
                    const pendingData =
                        (state?.pendingData as Record<string, unknown> | null) ?? {};
                    await this.conversationStateRepo.upsert(id, ctx.tenantId, {
                        pendingData: { ...pendingData, escalationReplied: true },
                    });
                } catch (error) {
                    this.logger.error(
                        `[ESCALATION_REPLIED_UPDATE_FAILED]: Failed to mark escalationReplied for conversation ${id}: ${
                            error instanceof Error ? error.message : String(error)
                        }`,
                    );
                }
            }

            this.wsGateway.emitNewMessage(ctx.tenantId, toNewMessagePayload(id, userMsg));
            let responseText = '';
            if (!fromProfessional) {
                responseText = await this.presenciaService.handleIncomingMessage({
                    tenantId: ctx.tenantId,
                    conversationId: id,
                    clientIdentifier: conv.clientIdentifier,
                    channel,
                    contentText: dto.contentText,
                    contentImageUrl: dto.contentImageUrl,
                    contentAudioUrl: dto.contentAudioUrl,
                    autoReplyEnabled: conv.autoReplyEnabled,
                    presenciaEnabled: conv.presenciaEnabled,
                });
                const bubbles = splitIntoResponseBubbles(responseText);
                const effectiveBubbles =
                    bubbles.length > 0 ? bubbles : responseText ? [{ content: responseText }] : [];

                for (const bubble of effectiveBubbles) {
                    let externalId: string | null = null;
                    if (channel === CHANNEL_WHATSAPP) {
                        const provider = this.channelRegistry.get(CHANNEL_WHATSAPP);
                        if (provider) {
                            // Enviar fisicamente primeiro, pra capturar o wamid retornado e
                            // evitar persistir mensagem "fantasma" caso o envio falhe.
                            bubbleContentAtFailure = bubble.content;
                            const sendResult = await provider.sendMessage({
                                tenantId: ctx.tenantId,
                                clientIdentifier: conv.clientIdentifier,
                                content: bubble.content,
                                replyToExternalId: bubble.replyToExternalId,
                            });
                            // Envio confirmado — se algo falhar a partir daqui (ex.: persistência),
                            // a bolha JÁ chegou ao cliente, então não deve aparecer como falha de envio.
                            bubbleContentAtFailure = undefined;
                            externalId = sendResult.messageId ?? null;
                        }
                    }
                    const presenciaMsg = await this.messageRepo.create(id, {
                        sender: 'presencia',
                        channel,
                        contentText: bubble.content,
                        ...(channel === CHANNEL_WHATSAPP
                            ? {
                                  metadata: {
                                      externalId: externalId ?? undefined,
                                      replyToExternalId: bubble.replyToExternalId,
                                  },
                              }
                            : {}),
                    });
                    this.wsGateway.emitNewMessage(
                        ctx.tenantId,
                        toNewMessagePayload(id, presenciaMsg),
                    );
                    this.domainEventEmitter.emit({
                        type: 'MESSAGE_OUTBOUND_AI',
                        tenantId: ctx.tenantId,
                        conversationId: id,
                        contactId: conv.contactId ?? undefined,
                        occurredAt: new Date(),
                        payload: { intent: 'unknown', contentLength: bubble.content.length },
                        source: 'PRESENCIA',
                    });
                }
            }
            return { contentText: responseText };
        } catch (error) {
            if (error instanceof UnprocessableEntityException) {
                throw error;
            }
            // Se a falha ocorreu durante o envio físico de uma bolha da IA (sendMessage),
            // ela não foi persistida (envia-antes-de-persistir) — logamos o conteúdo (truncado)
            // pra permitir debug/suporte depois ("o que a Presencia ia responder quando a Meta
            // rejeitou?").
            const bubbleSuffix =
                bubbleContentAtFailure !== undefined
                    ? ` | bolha com falha de envio (${bubbleContentAtFailure.length} chars): "${bubbleContentAtFailure.slice(0, 200)}${bubbleContentAtFailure.length > 200 ? '…' : ''}"`
                    : '';
            this.logger.error(
                `[MESSAGE_PROCESSING_ERROR]: Failed to process conversation message: ${
                    error instanceof Error ? error.message : String(error)
                }${bubbleSuffix}`,
                error instanceof Error ? error.stack : undefined,
            );
            return {
                contentText:
                    'Desculpe, tivemos um problema técnico momentâneo. Por favor, tente novamente.',
            };
        }
    }

    /** Inicia uma conversa WhatsApp via template aprovado; restrito a usuários de plataforma. */
    @Post('start-sandbox/:tenantId')
    @UseGuards(TenantIsolationGuard, PlatformAccessGuard)
    async startSandboxConversation(
        @Param('tenantId') targetTenantId: string,
        @Body() dto: StartSandboxConversationDto,
    ): Promise<{ conversationId: string }> {
        const tenant = await this.prisma.tenant.findUnique({ where: { id: targetTenantId } });
        if (!tenant) {
            throw new NotFoundException(`Tenant alvo não encontrado: ${targetTenantId}`);
        }

        const template = await this.prisma.whatsAppTemplate.findUnique({
            where: { id: dto.template_id, isActive: true },
        });
        if (!template) {
            throw new NotFoundException('Template não encontrado ou inativo');
        }

        const contact = await this.prisma.contact.findFirst({
            where: { id: dto.contact_id, tenantId: targetTenantId, deletedAt: null },
        });
        if (!contact) {
            throw new NotFoundException('Contato não encontrado neste tenant');
        }
        if (!contact.phoneE164) {
            throw new UnprocessableEntityException(
                'Contato não possui número de telefone E.164 cadastrado',
            );
        }

        const conversation = await this.conversationRepo.findOrCreateByChannel(
            targetTenantId,
            contact.phoneE164,
            'whatsapp',
        );

        const provider = this.channelRegistry.get(CHANNEL_WHATSAPP);
        if (provider) {
            await provider.sendMessage({
                tenantId: targetTenantId,
                clientIdentifier: contact.phoneE164,
                content: '',
                templateName: template.name,
                templateLanguage: template.language,
            });
        }

        await this.messageRepo.create(conversation.id, {
            sender: 'professional',
            channel: 'whatsapp',
            contentText: `[template:${template.name}]`,
        });

        return { conversationId: conversation.id };
    }

    /** Soft-deletes a conversation (some da lista até o cliente escrever de novo); 404 if not found or not in tenant. */
    @Delete(':id')
    @UseGuards(TenantIsolationGuard)
    async remove(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
    ): Promise<void> {
        await this.getConversationOrThrow(ctx.tenantId, id);
        await this.conversationRepo.softDelete(id);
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

    /** Finds or creates a conversation for a contact. Uses whatsapp channel when contact has phoneE164, otherwise app channel. */
    @Post('by-contact/:contactId')
    @UseGuards(TenantIsolationGuard)
    async startConversationByContact(
        @TenantContext() ctx: { tenantId: string },
        @Param('contactId') contactId: string,
    ): Promise<{ conversationId: string }> {
        const contact = await this.prisma.contact.findFirst({
            where: { id: contactId, tenantId: ctx.tenantId, deletedAt: null },
        });
        if (!contact) {
            throw new NotFoundException('Contato não encontrado');
        }

        const channel: MessageChannel = contact.phoneE164 ? 'whatsapp' : 'app';
        const clientIdentifier = contact.phoneE164 ?? contact.id;

        const conversation = await this.conversationRepo.findOrCreateByChannel(
            ctx.tenantId,
            clientIdentifier,
            channel,
        );

        if (conversation.contactId !== contactId) {
            await this.prisma.conversation.update({
                where: { id: conversation.id },
                data: { contactId },
            });
        }

        return { conversationId: conversation.id };
    }
}
