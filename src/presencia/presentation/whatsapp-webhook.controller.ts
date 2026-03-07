/**
 * Webhook da Meta para WhatsApp: verificação (GET) e recebimento de mensagens (POST).
 * @module presencia/presentation
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Body, Controller, Get, Post, Query, UnauthorizedException } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PresenciaService } from '../application/presencia.service';
import { ChannelProviderRegistry } from '../application/channel-provider.registry';
import { DomainEventEmitterService } from '../application/events/domain-event-emitter.service';
import { PresenciaWebSocketGateway, toNewMessagePayload } from './websocket.gateway';
import type { IConversationRepository } from '../domain/conversation.repository.interface';
import type { IMessageRepository } from '../domain/message.repository.interface';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { splitIntoMessageParts } from '../application/message-splitter.util';

const CHANNEL_WHATSAPP = 'whatsapp' as const;

@Controller('webhook/whatsapp')
export class WhatsappWebhookController {
    constructor(
        private readonly presenciaService: PresenciaService,
        private readonly channelRegistry: ChannelProviderRegistry,
        private readonly wsGateway: PresenciaWebSocketGateway,
        private readonly prisma: PrismaService,
        private readonly domainEventEmitter: DomainEventEmitterService,
        private readonly config: ConfigService,
        @Inject('IConversationRepository')
        private readonly conversationRepo: IConversationRepository,
        @Inject('IMessageRepository')
        private readonly messageRepo: IMessageRepository,
    ) {}

    @Get()
    verify(
        @Query('hub.mode') mode: string,
        @Query('hub.verify_token') token: string,
        @Query('hub.challenge') challenge: string,
    ): string {
        const expectedToken = this.config.get<string>('WHATSAPP_WEBHOOK_VERIFY_TOKEN');
        if (mode === 'subscribe' && expectedToken && token === expectedToken) {
            return challenge;
        }
        throw new UnauthorizedException('Verification failed');
    }

    @Post()
    async handleWebhook(@Body() body: unknown): Promise<void> {
        const provider = this.channelRegistry.get(CHANNEL_WHATSAPP);
        if (!provider) {
            return;
        }
        const normalized = await provider.parseIncoming(body);
        if (!normalized) {
            return;
        }
        const { tenantId, clientIdentifier, contentText, channel, metadata } = normalized;
        const phoneE164 = clientIdentifier;
        const digits = phoneE164.replace(/\D/g, '');

        const now = new Date();

        const existingContact = await this.prisma.contact.findUnique({
            where: { tenantId_phoneE164: { tenantId, phoneE164 } },
        });

        let isNewContact = false;
        const contact =
            existingContact == null
                ? await (async () => {
                      isNewContact = true;
                      return this.prisma.contact.create({
                          data: {
                              tenantId,
                              phoneE164,
                              source: 'whatsapp',
                              stage: 'new',
                              lastInboundAt: now,
                              lastMessageAt: now,
                          },
                      });
                  })()
                : await this.prisma.contact.update({
                      where: { id: existingContact.id },
                      data: {
                          ...(existingContact.deletedAt != null ? { deletedAt: null } : {}),
                          source: 'whatsapp',
                          lastInboundAt: now,
                          lastMessageAt: now,
                      },
                  });

        if (isNewContact) {
            this.domainEventEmitter.emit({
                type: 'CONTACT_CREATED',
                tenantId,
                contactId: contact.id,
                occurredAt: now,
                payload: { phoneE164, source: 'whatsapp' },
                source: 'WHATSAPP',
            });
        }

        let conversation =
            (await this.prisma.conversation.findUnique({
                where: {
                    tenantId_clientIdentifier: {
                        tenantId,
                        clientIdentifier: phoneE164,
                    },
                },
            })) ??
            (digits
                ? await this.prisma.conversation.findUnique({
                      where: {
                          tenantId_clientIdentifier: {
                              tenantId,
                              clientIdentifier: digits,
                          },
                      },
                  })
                : null);

        if (conversation && conversation.clientIdentifier !== phoneE164) {
            try {
                conversation = await this.prisma.conversation.update({
                    where: { id: conversation.id },
                    data: { clientIdentifier: phoneE164 },
                });
            } catch {
                // unique conflict — keep legacy record as-is
            }
        }

        if (!conversation) {
            conversation = await this.prisma.conversation.create({
                data: {
                    tenantId,
                    clientIdentifier: phoneE164,
                    contactId: contact.id,
                    channel: 'whatsapp',
                },
            });
        } else if (conversation.contactId !== contact.id) {
            conversation = await this.prisma.conversation.update({
                where: { id: conversation.id },
                data: { contactId: contact.id, channel: 'whatsapp' },
            });
        } else if (conversation.channel !== 'whatsapp') {
            conversation = await this.prisma.conversation.update({
                where: { id: conversation.id },
                data: { channel: 'whatsapp' },
            });
        }

        const clientMsg = await this.messageRepo.create(conversation.id as string, {
            sender: 'client',
            channel,
            contentText,
            metadata: metadata ?? undefined,
        });

        this.domainEventEmitter.emit({
            type: 'MESSAGE_INBOUND',
            tenantId,
            contactId: contact.id as string,
            conversationId: conversation.id as string,
            occurredAt: now,
            payload: { contentLength: contentText.length, channel },
            source: 'WHATSAPP',
        });

        this.wsGateway.emitNewMessage(
            tenantId,
            toNewMessagePayload(conversation.id as string, clientMsg),
        );
        if (!conversation.autoReplyEnabled) {
            return;
        }
        const responseText = await this.presenciaService.processMessage({
            tenantId,
            conversationId: conversation.id as string,
            clientIdentifier: phoneE164 as string,
            channel,
            contentText,
        });
        const parts = splitIntoMessageParts(responseText);
        const effectiveParts = parts.length > 0 ? parts : responseText ? [responseText] : [];

        for (const part of effectiveParts) {
            const presenciaMsg = await this.messageRepo.create(conversation.id as string, {
                sender: 'presencia',
                channel,
                contentText: part,
            });
            this.wsGateway.emitNewMessage(
                tenantId,
                toNewMessagePayload(conversation.id as string, presenciaMsg),
            );
            await provider.sendMessage({
                tenantId,
                clientIdentifier: phoneE164,
                content: part,
            });
            this.domainEventEmitter.emit({
                type: 'MESSAGE_OUTBOUND_AI',
                tenantId,
                contactId: contact.id,
                conversationId: conversation.id,
                occurredAt: now,
                payload: { intent: 'unknown', contentLength: part.length },
                source: 'PRESENCIA',
            });
        }

        await this.prisma.contact.update({
            where: { id: contact.id },
            data: { lastOutboundAt: now, lastMessageAt: now },
        });
    }
}
