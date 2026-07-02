/**
 * Webhook da Meta para WhatsApp: verificação (GET) e recebimento de mensagens (POST).
 * @module presencia/presentation
 * @author Presencia <@presencia.com.br>
 */
import {
    Body,
    Controller,
    Get,
    Logger,
    Post,
    Query,
    UnauthorizedException,
    UseGuards,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MetaSignatureGuard } from './guards/meta-signature.guard';
import { PresenciaService } from '../application/presencia.service';
import { ChannelProviderRegistry } from '../application/channel-provider.registry';
import { DomainEventEmitterService } from '../application/events/domain-event-emitter.service';
import { PresenciaWebSocketGateway, toNewMessagePayload } from './websocket.gateway';
import type { IConversationRepository } from '../domain/conversation.repository.interface';
import type { IMessageRepository } from '../domain/message.repository.interface';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { splitIntoMessageParts } from '../application/message-splitter.util';
import { normalizePhoneNumber } from '@/shared/utils/phone-normalizer.util';
import { WhatsAppChannelProvider } from '../infrastructure/channels/whatsapp/whatsapp-channel.provider';
import { RedisService } from '@/shared/infrastructure/cache/redis.service';
import { InternalConversationService } from '../application/internal-conversation.service';

const CHANNEL_WHATSAPP = 'whatsapp' as const;

@Controller('webhook/whatsapp')
export class WhatsappWebhookController {
    private readonly logger = new Logger(WhatsappWebhookController.name);
    // BUG 3.3: Substituído Set<string> in-memory (memory leak, não funciona em multi-pod)
    // por Redis com setNx + TTL de 1h — atômico e distribuído.

    constructor(
        private readonly presenciaService: PresenciaService,
        private readonly channelRegistry: ChannelProviderRegistry,
        private readonly wsGateway: PresenciaWebSocketGateway,
        private readonly prisma: PrismaService,
        private readonly domainEventEmitter: DomainEventEmitterService,
        private readonly config: ConfigService,
        private readonly redis: RedisService,
        @Inject('IConversationRepository')
        private readonly conversationRepo: IConversationRepository,
        @Inject('IMessageRepository')
        private readonly messageRepo: IMessageRepository,
        private readonly internalConversationService: InternalConversationService,
    ) {}

    // Cadência humana simulada: T_total = T_reacao + (N_caracteres / V_digitacao)
    private static readonly TYPING_SPEED_CPS = 7;
    private static readonly REACTION_MIN_MS = 2000;
    private static readonly REACTION_MAX_MS = 4000;
    // Typing indicator da WhatsApp Cloud API expira em 25s — renovamos antes
    private static readonly TYPING_RENEWAL_INTERVAL_MS = 20000;

    private calculateReactionDelay(): number {
        const min = WhatsappWebhookController.REACTION_MIN_MS;
        const max = WhatsappWebhookController.REACTION_MAX_MS;
        return min + Math.random() * (max - min);
    }

    private calculateTypingDelay(messageLength: number): number {
        const cps = WhatsappWebhookController.TYPING_SPEED_CPS;
        const base = (messageLength / cps) * 1000;
        const jitter = base * (Math.random() * 0.2 - 0.1);
        return Math.max(800, base + jitter);
    }

    private sleep(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /** Dorme mantendo o typing indicator vivo, enviando-o imediatamente e renovando antes do TTL de 25s. */
    private async sleepWithTyping(
        ms: number,
        tenantId: string,
        messageId: string | null,
        provider: WhatsAppChannelProvider,
    ): Promise<void> {
        // Enviar typing indicator imediatamente no início do sleep
        if (messageId && typeof provider.sendTypingIndicator === 'function') {
            await provider.sendTypingIndicator(tenantId, messageId);
        }
        const renewEvery = WhatsappWebhookController.TYPING_RENEWAL_INTERVAL_MS;
        let remaining = ms;
        while (remaining > renewEvery) {
            await this.sleep(renewEvery);
            remaining -= renewEvery;
            if (messageId && typeof provider.sendTypingIndicator === 'function') {
                await provider.sendTypingIndicator(tenantId, messageId);
            }
        }
        if (remaining > 0) await this.sleep(remaining);
    }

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
    @UseGuards(MetaSignatureGuard)
    async handleWebhook(@Body() body: unknown): Promise<void> {
        try {
            const provider = this.channelRegistry.get(CHANNEL_WHATSAPP);
            if (!provider) {
                return;
            }
            const normalized = await provider.parseIncoming(body);
            if (!normalized) {
                return;
            }

            // 🔐 Deduplicação via Redis — atômica, distribuída, TTL 1h
            // BUG 3.3: setNx retorna false se a chave JÁ EXISTE (duplicata)
            const externalId = (normalized.metadata as { externalId?: string })?.externalId;
            if (externalId) {
                const isNew = await this.redis.setNx(`wh:meta:${externalId}`, '1', 3600);
                if (!isNew) {
                    this.logger.debug(
                        `[WEBHOOK_DEDUP]: Duplicate webhook ignored (externalId=${externalId})`,
                    );
                    return;
                }
            }

            const { tenantId, clientIdentifier, contentText, channel, metadata } = normalized;
            // Normalizar número para formato padrão E.164 com 9 para móvel brasileiro
            const phoneE164 = normalizePhoneNumber(clientIdentifier);
            const profileName = (metadata as { profileName?: string })?.profileName || null;
            const digits = phoneE164.replace(/\D/g, '');

            const now = new Date();

            // Verificar se o remetente é um profissional registrado → rotear para modo interno
            const professional = await this.internalConversationService.findProfessionalByPhone(
                tenantId,
                phoneE164,
            );
            if (professional) {
                const internalConv =
                    await this.internalConversationService.upsertInternalConversation(
                        tenantId,
                        professional.id,
                        phoneE164,
                    );
                await this.messageRepo.create(internalConv.id, {
                    sender: 'professional',
                    channel,
                    contentText,
                    metadata: metadata ?? undefined,
                });

                // Processamos em background (sem debounce/typing simulado — não é
                // necessário para o canal interno do profissional) para não bloquear
                // a resposta HTTP 200 ao webhook da Meta.
                const whatsappProviderForInternal = provider as WhatsAppChannelProvider;
                setTimeout(() => {
                    void (async () => {
                        try {
                            const responseText = await this.presenciaService.processMessage({
                                tenantId,
                                conversationId: internalConv.id,
                                clientIdentifier: `internal:${phoneE164}`,
                                channel,
                                contentText,
                            });
                            if (!responseText) return;

                            const parts = splitIntoMessageParts(responseText);
                            const effectiveParts = parts.length > 0 ? parts : [responseText];

                            for (const part of effectiveParts) {
                                const presenciaMsg = await this.messageRepo.create(
                                    internalConv.id,
                                    {
                                        sender: 'presencia',
                                        channel,
                                        contentText: part,
                                    },
                                );
                                this.wsGateway.emitNewMessage(
                                    tenantId,
                                    toNewMessagePayload(internalConv.id, presenciaMsg),
                                );
                                this.domainEventEmitter.emit({
                                    type: 'MESSAGE_OUTBOUND_AI',
                                    tenantId,
                                    conversationId: internalConv.id,
                                    occurredAt: new Date(),
                                    payload: { intent: 'unknown', contentLength: part.length },
                                    source: 'PRESENCIA',
                                });
                                await whatsappProviderForInternal.sendMessage({
                                    tenantId,
                                    clientIdentifier: phoneE164,
                                    content: part,
                                });
                            }
                        } catch (asyncError) {
                            this.logger.error(
                                `[INTERNAL_WEBHOOK_ASYNC_ERROR]: Failed to process internal secretary reply: ${
                                    asyncError instanceof Error
                                        ? asyncError.message
                                        : String(asyncError)
                                }`,
                                asyncError instanceof Error ? asyncError.stack : undefined,
                            );
                        }
                    })();
                }, 0);
                return;
            }

            // Buscar contato por número normalizado
            let existingContact = await this.prisma.contact.findUnique({
                where: { tenantId_phoneE164: { tenantId, phoneE164 } },
            });

            // Se não encontrou e é número móvel, tentar buscar sem o 9 (compatibilidade com dados antigos)
            if (!existingContact) {
                const phoneWithoutNine = phoneE164.replace(/(\+55\d{2})9(\d{8})$/, '$1$2');
                if (phoneWithoutNine !== phoneE164) {
                    existingContact = await this.prisma.contact.findUnique({
                        where: { tenantId_phoneE164: { tenantId, phoneE164: phoneWithoutNine } },
                    });
                    // Se encontrou com número antigo, atualizar para número normalizado
                    if (existingContact) {
                        await this.prisma.contact.update({
                            where: { id: existingContact.id },
                            data: { phoneE164 },
                        });
                        existingContact.phoneE164 = phoneE164;
                    }
                }
            }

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
                                  name: profileName,
                                  lastInboundAt: now,
                                  lastMessageAt: now,
                              },
                          });
                      })()
                    : await this.prisma.contact.update({
                          where: { id: existingContact.id },
                          data: {
                              ...(existingContact.deletedAt != null ? { deletedAt: null } : {}),
                              ...(profileName && !existingContact.name
                                  ? { name: profileName }
                                  : {}),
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

            // Buscar conversa existente por número normalizado
            let conversation = await this.prisma.conversation.findUnique({
                where: {
                    tenantId_clientIdentifier: {
                        tenantId,
                        clientIdentifier: phoneE164,
                    },
                },
            });

            // Se não encontrou e o número tem variação de formato (com/sem 9), tentar buscar
            if (!conversation) {
                // Tentar buscar por número SEM o 9 (formato antigo)
                const phoneWithoutNine = phoneE164.replace(/(\+55\d{2})9(\d{8})$/, '$1$2');
                if (phoneWithoutNine !== phoneE164) {
                    conversation = await this.prisma.conversation.findUnique({
                        where: {
                            tenantId_clientIdentifier: {
                                tenantId,
                                clientIdentifier: phoneWithoutNine,
                            },
                        },
                    });
                }
            }

            // Fallback: buscar por apenas dígitos (compatibilidade com dados antigos)
            if (!conversation && digits) {
                conversation = await this.prisma.conversation.findUnique({
                    where: {
                        tenantId_clientIdentifier: {
                            tenantId,
                            clientIdentifier: digits,
                        },
                    },
                });
            }

            if (conversation && conversation.clientIdentifier !== phoneE164) {
                try {
                    conversation = await this.prisma.conversation.update({
                        where: { id: conversation.id },
                        data: { clientIdentifier: phoneE164 },
                    });
                    // Identifier normalizado — frontend precisa atualizar a lista
                    this.wsGateway.emitConversationUpdated(tenantId, {
                        conversationId: conversation.id as string,
                        clientIdentifier: phoneE164,
                        contactId: contact.id as string,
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
                this.wsGateway.emitConversationUpdated(tenantId, {
                    conversationId: conversation.id as string,
                    clientIdentifier: phoneE164,
                    contactId: contact.id as string,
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

            if (!conversation.autoReplyEnabled || !conversation.presenciaEnabled) {
                return;
            }

            const whatsappProvider = provider as WhatsAppChannelProvider;

            // BUG 4.1.2: Debounce de Rajadas (Burst Messages) - 5 segundos
            // Grava timestamp no Redis, aguarda 5s, e só processa se nenhum novo webhook chegou
            const debounceKey = `debounce:burst:${conversation.id}`;
            const burstTimestamp = now.getTime().toString();
            await this.redis.set(debounceKey, burstTimestamp, 15); // TTL de folga

            // O controller retorna 200 OK instantaneamente pro Webhook. O processamento é assíncrono.
            setTimeout(() => {
                void (async () => {
                    try {
                        const currentTimestamp = await this.redis.get(debounceKey);
                        if (currentTimestamp !== burstTimestamp) {
                            this.logger.debug(
                                `[BURST_DEBOUNCE_DROPPED]: Mensagem atropelada pela rajada, deixando a mais recente seguir. convId=${conversation.id}`,
                            );
                            return; // Faz silêncio, a próxima mensagem fará o request da IA puxando tudo do banco
                        }

                        this.logger.debug(
                            `[BURST_DEBOUNCE_PASSED]: 5s de silêncio atingido, processando lote para convId=${conversation.id}`,
                        );

                        // ── FASE 1: REAÇÃO ──
                        // Simula tempo humano de leitura/reflexão (T_reacao: 2-4s).
                        // Mensagem permanece como "entregue" (✓✓ cinza) enquanto isso.
                        if (
                            externalId &&
                            typeof whatsappProvider.sendTypingIndicator === 'function'
                        ) {
                            await this.sleep(this.calculateReactionDelay());
                        }

                        // ── FASE 2: DIGITAÇÃO ──
                        // Agora marca como lida (✓✓ azul) + ativa "digitando..."
                        if (
                            externalId &&
                            typeof whatsappProvider.sendTypingIndicator === 'function'
                        ) {
                            await whatsappProvider.sendTypingIndicator(tenantId, externalId);
                        }

                        // Processar mensagem (enquanto user vê "digitando...")
                        const responseText = await this.presenciaService.processMessage({
                            tenantId,
                            conversationId: conversation.id as string,
                            clientIdentifier: phoneE164,
                            channel,
                            contentText,
                        });

                        // Se rate limit ou timeout ocorrer, service retorna string vazia
                        if (!responseText) return;

                        const parts = splitIntoMessageParts(responseText);
                        const effectiveParts = parts.length > 0 ? parts : [responseText];

                        // ── FASE 3: RESPOSTA ──
                        for (const part of effectiveParts) {
                            // T_typing = N_caracteres / V_digitacao, renovando o indicador se exceder o TTL de 25s
                            await this.sleepWithTyping(
                                this.calculateTypingDelay(part.length),
                                tenantId,
                                externalId ?? null,
                                whatsappProvider,
                            );

                            // Salvar no banco e emitir WS
                            const presenciaMsg = await this.messageRepo.create(
                                conversation.id as string,
                                {
                                    sender: 'presencia',
                                    channel,
                                    contentText: part,
                                },
                            );
                            this.wsGateway.emitNewMessage(
                                tenantId,
                                toNewMessagePayload(conversation.id as string, presenciaMsg),
                            );
                            this.domainEventEmitter.emit({
                                type: 'MESSAGE_OUTBOUND_AI',
                                tenantId,
                                conversationId: conversation.id as string,
                                contactId: contact.id as string,
                                occurredAt: new Date(),
                                payload: { intent: 'unknown', contentLength: part.length },
                                source: 'PRESENCIA',
                            });

                            // Enviar fisicamente a mensagem (typing some automaticamente no WA)
                            await provider.sendMessage({
                                tenantId,
                                clientIdentifier: phoneE164,
                                content: part,
                            });
                        }

                        await this.prisma.contact.update({
                            where: { id: contact.id },
                            data: { lastOutboundAt: new Date(), lastMessageAt: new Date() },
                        });
                    } catch (asyncError) {
                        this.logger.error(
                            `[WEBHOOK_ASYNC_ERROR]: Failed to process async webhook loop: ${
                                asyncError instanceof Error
                                    ? asyncError.message
                                    : String(asyncError)
                            }`,
                            asyncError instanceof Error ? asyncError.stack : undefined,
                        );
                    }
                })();
            }, 5000); // 5 segundos de espera (Debounce)
        } catch (error) {
            // Log error but don't re-throw to prevent webhook re-delivery from Meta
            this.logger.error(
                `[WEBHOOK_ERROR]: Failed to process webhook: ${
                    error instanceof Error ? error.message : String(error)
                }`,
                error instanceof Error ? error.stack : undefined,
            );
            // Return silently (HTTP 200) to prevent Meta from re-sending the webhook
            return;
        }
    }
}
