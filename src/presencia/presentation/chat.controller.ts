import {
    Body,
    Controller,
    Get,
    Logger,
    NotFoundException,
    Param,
    Patch,
    Post,
    Query,
    Req,
    UnprocessableEntityException,
    UseGuards,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { ProfessionalGuard } from '@/shared/infrastructure/auth/professional.guard';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { TenantContext } from '@/shared/infrastructure/auth/tenant-context.decorator';
import { PresenciaService } from '../application/presencia.service';
import { InternalConversationService } from '../application/internal-conversation.service';
import type { IConversationRepository } from '../domain/conversation.repository.interface';
import type { IMessageRepository } from '../domain/message.repository.interface';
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
import type { Conversation } from '../domain/conversation.types';
import { PresenciaWebSocketGateway, toNewMessagePayload } from './websocket.gateway';
import { ChannelProviderRegistry } from '../application/channel-provider.registry';
import { DomainEventEmitterService } from '../application/events/domain-event-emitter.service';
import { splitIntoMessageParts } from '../application/message-splitter.util';

const CHANNEL_WHATSAPP = 'whatsapp' as const;

@Controller('conversation')
@UseGuards(FirebaseAuthGuard)
export class ChatController {
    private readonly logger = new Logger(ChatController.name);

    constructor(
        private readonly presenciaService: PresenciaService,
        @Inject('IConversationRepository')
        private readonly conversationRepo: IConversationRepository,
        @Inject('IMessageRepository')
        private readonly messageRepo: IMessageRepository,
        private readonly wsGateway: PresenciaWebSocketGateway,
        private readonly channelRegistry: ChannelProviderRegistry,
        private readonly domainEventEmitter: DomainEventEmitterService,
        private readonly prisma: PrismaService,
        private readonly internalConversationService: InternalConversationService,
    ) {}

    /** Upserts the internal conversation for the authenticated professional and returns its id and secretary name. */
    @Get('internal')
    @UseGuards(TenantIsolationGuard, TenantEntitlementGuard, ProfessionalGuard)
    async getOrCreateInternalConversation(
        @TenantContext() ctx: { tenantId: string },
        @Req() req: { professionalProfile: { id: string; phoneE164?: string | null } },
    ): Promise<{ conversationId: string; profileName: string }> {
        const { professionalProfile } = req;
        const identifier = professionalProfile.phoneE164 ?? `app:${professionalProfile.id}`;
        const [conv, profile] = await Promise.all([
            this.internalConversationService.upsertInternalConversation(
                ctx.tenantId,
                professionalProfile.id,
                identifier,
            ),
            this.prisma.assistantProfile.findFirst({
                where: {
                    tenantId: ctx.tenantId,
                    mode: 'internal',
                    isDefault: true,
                    isActive: true,
                },
                select: { name: true },
            }),
        ]);
        return { conversationId: conv.id, profileName: profile?.name ?? 'Secretária' };
    }

    /** Lists team members with their authorized WhatsApp phone for internal secretary. */
    @Get('internal/phones')
    @UseGuards(TenantIsolationGuard, TenantEntitlementGuard, ProfessionalGuard)
    async listAuthorizedPhones(
        @TenantContext() ctx: { tenantId: string },
    ): Promise<{ id: string; displayName: string; phoneE164: string | null }[]> {
        const members = await this.prisma.professionalProfile.findMany({
            where: { tenantId: ctx.tenantId },
            select: { id: true, displayName: true, phoneE164: true },
            orderBy: { displayName: 'asc' },
        });
        return members.map(m => ({ id: m.id, displayName: m.displayName, phoneE164: m.phoneE164 }));
    }

    /** Sets (or clears) the authorized WhatsApp phone for a team member. */
    @Patch('internal/phones/:id')
    @UseGuards(TenantIsolationGuard, TenantEntitlementGuard, ProfessionalGuard)
    async setAuthorizedPhone(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
        @Body() body: { phoneE164: string | null },
    ): Promise<void> {
        const existing = await this.prisma.professionalProfile.findFirst({
            where: { id, tenantId: ctx.tenantId },
            select: { id: true },
        });
        if (!existing) throw new NotFoundException('Professional not found');
        await this.prisma.professionalProfile.update({
            where: { id },
            data: { phoneE164: body.phoneE164 ?? null },
        });
    }

    /** Lists conversations for the tenant with last message preview and autoReply state. */
    @Get()
    @UseGuards(TenantIsolationGuard)
    async list(@TenantContext() ctx: { tenantId: string }): Promise<ConversationListItemDto[]> {
        const conversations = await this.conversationRepo.findManyByTenantId(ctx.tenantId);
        const items: ConversationListItemDto[] = [];
        for (const c of conversations) {
            if (c.mode === 'internal') continue;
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
        let displayName: string | undefined;
        if (conv.mode === 'internal') {
            const profile = await this.prisma.assistantProfile.findFirst({
                where: {
                    tenantId: ctx.tenantId,
                    mode: 'internal',
                    isDefault: true,
                    isActive: true,
                },
                select: { name: true },
            });
            displayName = profile?.name ?? 'Secretária';
        }
        return {
            id: conv.id,
            tenantId: conv.tenantId,
            clientIdentifier: conv.clientIdentifier,
            ...(displayName && { displayName }),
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
            let responseText = '';
            if (conversation.autoReplyEnabled && conversation.presenciaEnabled) {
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
                const effectiveParts =
                    parts.length > 0 ? parts : responseText ? [responseText] : [];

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
        try {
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
            if (!fromProfessional && conv.autoReplyEnabled && conv.presenciaEnabled) {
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
                const effectiveParts =
                    parts.length > 0 ? parts : responseText ? [responseText] : [];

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
                        payload: { intent: 'unknown', contentLength: part.length },
                        source: 'PRESENCIA',
                    });
                }
            }
            return { contentText: responseText };
        } catch (error) {
            this.logger.error(
                `[MESSAGE_PROCESSING_ERROR]: Failed to process conversation message: ${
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
