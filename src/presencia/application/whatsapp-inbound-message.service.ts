import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChannelProviderRegistry } from './channel-provider.registry';
import { PresenciaService } from './presencia.service';
import { DomainEventEmitterService } from './events/domain-event-emitter.service';
import { PresenciaWebSocketGateway, toNewMessagePayload } from '../presentation/websocket.gateway';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { RedisService } from '@/shared/infrastructure/cache/redis.service';
import { splitIntoResponseBubbles } from './message-splitter.util';
import type { IMessageRepository } from '../domain/message.repository.interface';
import type { NormalizedIncomingMessage } from '../domain/messaging-channel.provider';
import { WhatsAppChannelProvider } from '../infrastructure/channels/whatsapp/whatsapp-channel.provider';
import { Inject } from '@nestjs/common';

const CHANNEL_WHATSAPP = 'whatsapp' as const;

/** Tudo que o worker do debounce precisa pra gerar e enviar a resposta de um turno. */
interface DebouncedTurnContext {
    tenantId: string;
    conversationId: string;
    presenciaEnabled: boolean;
    phoneE164: string;
    channel: NormalizedIncomingMessage['channel'];
    contentText: string;
    externalId: string | undefined;
    contactId: string;
    replyToExternalId: string | undefined;
    mediaId: string | undefined;
    mediaKind: 'image' | 'audio' | undefined;
    burstTimestamp: string;
    debounceKey: string;
}

/**
 * Pipeline de ingestão de mensagem, extraído de WhatsappWebhookController pra
 * ser reutilizado tanto pelo webhook da Meta quanto pelo da Evolution: resolve
 * contato/conversa, roda o debounce de rajada, chama a IA, divide a resposta
 * em bolhas, envia e persiste. Não conhece formato de payload de nenhum
 * provedor — só trabalha com NormalizedIncomingMessage.
 * @module presencia/application
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class WhatsAppInboundMessageService {
    private readonly logger = new Logger(WhatsAppInboundMessageService.name);

    // Cadência humana simulada: T_total = T_reacao + (N_caracteres / V_digitacao)
    private static readonly TYPING_SPEED_CPS = 7;
    private static readonly REACTION_MIN_MS = 2000;
    private static readonly REACTION_MAX_MS = 4000;
    // Typing indicator da WhatsApp Cloud API expira em 25s — renovamos antes
    private static readonly TYPING_RENEWAL_INTERVAL_MS = 20000;
    // Folga antes de marcar offline de novo, simulando alguém que não fecha
    // o WhatsApp assim que manda a última mensagem (só tem efeito na Evolution).
    private static readonly OFFLINE_GRACE_MS = 8000;
    // Lock de geração por conversa: garante um worker gerando resposta por vez,
    // mesmo quando o debounce deixa passar workers de rajadas com timestamps
    // distintos ou de colisão de timestamp. O TTL é só rede de segurança pra
    // crash no meio da geração — o caminho normal sempre libera no finally.
    private static readonly GEN_LOCK_TTL_S = 240;
    private static readonly GEN_LOCK_RETRY_MS = 8000;
    private static readonly GEN_LOCK_MAX_RETRIES = 5;

    constructor(
        private readonly presenciaService: PresenciaService,
        private readonly channelRegistry: ChannelProviderRegistry,
        private readonly wsGateway: PresenciaWebSocketGateway,
        private readonly prisma: PrismaService,
        private readonly domainEventEmitter: DomainEventEmitterService,
        private readonly redis: RedisService,
        private readonly config: ConfigService,
        @Inject('IMessageRepository')
        private readonly messageRepo: IMessageRepository,
    ) {}

    private calculateReactionDelay(): number {
        const min = WhatsAppInboundMessageService.REACTION_MIN_MS;
        const max = WhatsAppInboundMessageService.REACTION_MAX_MS;
        return min + Math.random() * (max - min);
    }

    private calculateTypingDelay(messageLength: number): number {
        const cps = WhatsAppInboundMessageService.TYPING_SPEED_CPS;
        const base = (messageLength / cps) * 1000;
        const jitter = base * (Math.random() * 0.2 - 0.1);
        return Math.max(800, base + jitter);
    }

    private sleep(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Dispara uma sinalização best-effort (presença online, marcar como lida)
     * sem bloquear a pipeline esperando a resposta da rede — nada depende do
     * resultado dessas chamadas, então esperá-las só soma latência à resposta.
     */
    private fireAndForget(promise: Promise<void>, tag: string): void {
        promise.catch(error => {
            this.logger.warn(`[${tag}]: ${error instanceof Error ? error.message : String(error)}`);
        });
    }

    /** Dorme mantendo o typing indicator vivo, enviando-o imediatamente e renovando antes do TTL de 25s. */
    private async sleepWithTyping(
        ms: number,
        tenantId: string,
        clientIdentifier: string,
        messageId: string | null,
        provider: WhatsAppChannelProvider,
    ): Promise<void> {
        if (messageId) {
            await provider.sendTypingIndicator(tenantId, clientIdentifier, messageId, ms);
        }
        const renewEvery = WhatsAppInboundMessageService.TYPING_RENEWAL_INTERVAL_MS;
        let remaining = ms;
        while (remaining > renewEvery) {
            await this.sleep(renewEvery);
            remaining -= renewEvery;
            if (messageId) {
                await provider.sendTypingIndicator(
                    tenantId,
                    clientIdentifier,
                    messageId,
                    renewEvery,
                );
            }
        }
        if (remaining > 0) await this.sleep(remaining);
    }

    async ingest(normalized: NormalizedIncomingMessage): Promise<void> {
        const provider = this.channelRegistry.get(CHANNEL_WHATSAPP);
        if (!provider) return;

        const { tenantId, connectionId, clientIdentifier, contentText, channel, metadata } =
            normalized;
        const phoneE164 = clientIdentifier;
        const profileName = (metadata as { profileName?: string })?.profileName || null;
        const digits = phoneE164.replace(/\D/g, '');
        const externalId = (metadata as { externalId?: string })?.externalId;

        // Idempotência de webhook: Meta e Evolution reentregam o mesmo evento
        // (retry por lentidão do endpoint, MESSAGES_UPSERT repetido). Sem esta
        // trava, cada reentrega persiste uma mensagem duplicada do cliente e
        // dispara uma resposta extra da IA — a mesma conversa acaba com várias
        // saudações e perguntas repetidas. setNx é atômico e distribuído.
        if (externalId) {
            const isFirstDelivery = await this.redis.setNx(
                `wh:inbound:${tenantId}:${externalId}`,
                '1',
                3600,
            );
            if (!isFirstDelivery) {
                this.logger.debug(
                    `[INBOUND_DEDUP]: entrega duplicada ignorada (externalId=${externalId})`,
                );
                return;
            }
        }

        const now = new Date();

        let existingContact = await this.prisma.contact.findUnique({
            where: { tenantId_phoneE164: { tenantId, phoneE164 } },
        });

        if (!existingContact) {
            const phoneWithoutNine = phoneE164.replace(/(\+55\d{2})9(\d{8})$/, '$1$2');
            if (phoneWithoutNine !== phoneE164) {
                existingContact = await this.prisma.contact.findUnique({
                    where: { tenantId_phoneE164: { tenantId, phoneE164: phoneWithoutNine } },
                });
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
                          ...(profileName && !existingContact.name ? { name: profileName } : {}),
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

        let conversation = await this.prisma.conversation.findUnique({
            where: { tenantId_clientIdentifier: { tenantId, clientIdentifier: phoneE164 } },
        });

        if (!conversation) {
            const phoneWithoutNine = phoneE164.replace(/(\+55\d{2})9(\d{8})$/, '$1$2');
            if (phoneWithoutNine !== phoneE164) {
                conversation = await this.prisma.conversation.findUnique({
                    where: {
                        tenantId_clientIdentifier: { tenantId, clientIdentifier: phoneWithoutNine },
                    },
                });
            }
        }

        if (!conversation && digits) {
            conversation = await this.prisma.conversation.findUnique({
                where: { tenantId_clientIdentifier: { tenantId, clientIdentifier: digits } },
            });
        }

        if (conversation && conversation.clientIdentifier !== phoneE164) {
            try {
                conversation = await this.prisma.conversation.update({
                    where: { id: conversation.id },
                    // updatedAt não é mais automático (@updatedAt removido) —
                    // seta explicitamente aqui porque isso representa uma
                    // mensagem nova chegando, que deve subir a conversa na lista.
                    data: { clientIdentifier: phoneE164, updatedAt: now },
                });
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
            const platformAlertsTenantId = this.config.get<string>('PLATFORM_ALERTS_TENANT_ID');
            conversation = await this.prisma.conversation.create({
                data: {
                    tenantId,
                    clientIdentifier: phoneE164,
                    contactId: contact.id,
                    channel: 'whatsapp',
                    connectionId,
                    ...(platformAlertsTenantId &&
                        tenantId === platformAlertsTenantId && { autoReplyEnabled: false }),
                },
            });
            this.wsGateway.emitConversationUpdated(tenantId, {
                conversationId: conversation.id as string,
                clientIdentifier: phoneE164,
                contactId: contact.id as string,
            });
        } else {
            // Toda mensagem inbound conta como atividade real da conversa —
            // updatedAt não é mais automático (@updatedAt removido do schema
            // porque bumpava até em toggles de auto-reply/presencia), então
            // precisa ser tocado explicitamente aqui, mesmo quando nenhum
            // outro campo muda (caso mais comum: conversa já estabelecida
            // recebendo mais uma mensagem do mesmo contato/conexão).
            const needsFieldSync =
                conversation.contactId !== contact.id ||
                conversation.connectionId !== connectionId ||
                conversation.deletedAt != null ||
                conversation.channel !== 'whatsapp';
            conversation = await this.prisma.conversation.update({
                where: { id: conversation.id },
                data: {
                    updatedAt: now,
                    ...(needsFieldSync && {
                        contactId: contact.id,
                        channel: 'whatsapp',
                        connectionId,
                        // Cliente escrevendo de novo "ressuscita" uma conversa
                        // apagada (soft-delete) — mesmo padrão do Contact.deletedAt acima.
                        ...(conversation.deletedAt != null && { deletedAt: null }),
                    }),
                },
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

        const debounceKey = `debounce:burst:${conversation.id}`;
        const burstTimestamp = now.getTime().toString();
        // TTL precisa sobreviver ao pior caso de GEN_LOCK_RETRY (5000ms inicial +
        // até 5 tentativas de 8000ms = 45s) somado à digitação simulada de uma
        // resposta anterior ainda em andamento — 15s expirava no meio disso e o
        // worker lia a chave já sumida, achando (errado) que uma rajada mais nova
        // tinha assumido, e descartava a mensagem sem ninguém pra responder no lugar.
        // Alinhado ao GEN_LOCK_TTL_S: mesmo teto já usado como rede de segurança
        // pra um turno inteiro de geração.
        await this.redis.set(
            debounceKey,
            burstTimestamp,
            WhatsAppInboundMessageService.GEN_LOCK_TTL_S,
        );

        this.scheduleDebouncedTurn(
            {
                tenantId,
                conversationId: conversation.id as string,
                presenciaEnabled: conversation.presenciaEnabled,
                phoneE164,
                channel,
                contentText,
                externalId,
                contactId: contact.id as string,
                replyToExternalId: (metadata as { replyToExternalId?: string } | undefined)
                    ?.replyToExternalId,
                mediaId: (metadata as { mediaId?: string } | undefined)?.mediaId,
                mediaKind: (metadata as { mediaKind?: 'image' | 'audio' } | undefined)?.mediaKind,
                burstTimestamp,
                debounceKey,
            },
            0,
            5000,
        );
    }

    /** Agenda (ou re-arma) o worker do debounce pra rodar daqui a `delayMs`. */
    private scheduleDebouncedTurn(
        ctx: DebouncedTurnContext,
        attempt: number,
        delayMs: number,
    ): void {
        setTimeout(() => {
            void this.runDebouncedTurn(ctx, attempt).catch(error => {
                this.logger.error(
                    `[WEBHOOK_ASYNC_ERROR]: Failed to process async webhook loop: ${
                        error instanceof Error ? error.message : String(error)
                    }`,
                    error instanceof Error ? error.stack : undefined,
                );
            });
        }, delayMs);
    }

    /**
     * Gera e envia a resposta de um turno, respeitando:
     *  - o debounce de rajada (só a mensagem mais recente segue);
     *  - um lock de geração por conversa (`presencia:gen:<id>`) pra nunca ter
     *    dois workers gerando resposta pra mesma conversa ao mesmo tempo —
     *    cobre colisão de burstTimestamp e rajadas com timestamps distintos que
     *    o debounce sozinho deixaria passar.
     *
     * Follow-up genuíno (mensagem mais nova que a geração em curso) re-arma o
     * worker até GEN_LOCK_MAX_RETRIES vezes e responde assim que o lock liberar.
     */
    private async runDebouncedTurn(ctx: DebouncedTurnContext, attempt: number): Promise<void> {
        const {
            tenantId,
            conversationId,
            presenciaEnabled,
            phoneE164,
            channel,
            contentText,
            externalId,
            contactId,
            replyToExternalId,
            mediaId,
            mediaKind,
            burstTimestamp,
            debounceKey,
        } = ctx;

        const provider = this.channelRegistry.get(CHANNEL_WHATSAPP);
        if (!provider) return;
        const whatsappProvider = provider as WhatsAppChannelProvider;

        const currentTimestamp = await this.redis.get(debounceKey);
        if (currentTimestamp !== burstTimestamp) {
            this.logger.debug(
                `[BURST_DEBOUNCE_DROPPED]: Mensagem atropelada pela rajada, deixando a mais recente seguir. convId=${conversationId}`,
            );
            return;
        }

        const genLockKey = `presencia:gen:${conversationId}`;
        const gotLock = await this.redis.setNx(
            genLockKey,
            burstTimestamp,
            WhatsAppInboundMessageService.GEN_LOCK_TTL_S,
        );
        if (!gotLock) {
            const holderTimestamp = await this.redis.get(genLockKey);
            // Quem segura o lock já processa algo tão novo quanto (ou mais novo
            // que) esta mensagem — ex.: colisão de timestamp na mesma rajada. A
            // resposta em curso já cobre; nada a fazer.
            if (holderTimestamp && Number(holderTimestamp) >= Number(burstTimestamp)) {
                this.logger.debug(
                    `[GEN_LOCK_COVERED]: geração em curso já cobre esta mensagem, abortando worker. convId=${conversationId}`,
                );
                return;
            }
            // Esta mensagem é mais nova (follow-up genuíno). Re-arma pra
            // responder assim que a geração em curso liberar o lock.
            if (attempt < WhatsAppInboundMessageService.GEN_LOCK_MAX_RETRIES) {
                this.logger.debug(
                    `[GEN_LOCK_RETRY]: geração em curso, re-armando worker (tentativa ${
                        attempt + 1
                    }/${WhatsAppInboundMessageService.GEN_LOCK_MAX_RETRIES}). convId=${conversationId}`,
                );
                this.scheduleDebouncedTurn(
                    ctx,
                    attempt + 1,
                    WhatsAppInboundMessageService.GEN_LOCK_RETRY_MS,
                );
            } else {
                this.logger.warn(
                    `[GEN_LOCK_GIVEUP]: lock de geração não liberou a tempo, follow-up não respondido. convId=${conversationId}`,
                );
            }
            return;
        }

        let bubbleContentAtFailure: string | undefined;
        let lockReleased = false;
        const releaseGenLock = async (): Promise<void> => {
            if (lockReleased) return;
            lockReleased = true;
            await this.redis.del(genLockKey).catch(() => undefined);
        };
        try {
            // Uma rajada ainda mais nova chegou entre o check do debounce e a
            // tomada do lock — deixa o worker dela assumir com contexto completo.
            const stillLatest = await this.redis.get(debounceKey);
            if (stillLatest !== burstTimestamp) {
                this.logger.debug(
                    `[BURST_DEBOUNCE_DROPPED]: rajada mais nova após o lock, abortando. convId=${conversationId}`,
                );
                return;
            }

            this.fireAndForget(
                whatsappProvider.setOnlinePresence(tenantId, phoneE164, 'available'),
                'ONLINE_PRESENCE_ERROR',
            );
            try {
                if (externalId) {
                    await this.sleep(this.calculateReactionDelay());
                    this.fireAndForget(
                        whatsappProvider.markAsRead(tenantId, phoneE164, externalId),
                        'MARK_AS_READ_ERROR',
                    );
                }

                const responseText = await this.presenciaService.handleIncomingMessage({
                    tenantId,
                    conversationId,
                    clientIdentifier: phoneE164,
                    channel,
                    contentText,
                    autoReplyEnabled: true,
                    presenciaEnabled,
                    replyToExternalId,
                    mediaId,
                    mediaKind,
                });

                if (!responseText) return;

                const bubbles = splitIntoResponseBubbles(responseText);
                const effectiveBubbles = bubbles.length > 0 ? bubbles : [{ content: responseText }];

                for (const bubble of effectiveBubbles) {
                    await this.sleepWithTyping(
                        this.calculateTypingDelay(bubble.content.length),
                        tenantId,
                        phoneE164,
                        externalId ?? null,
                        whatsappProvider,
                    );

                    bubbleContentAtFailure = bubble.content;
                    const sendResult = await provider.sendMessage({
                        tenantId,
                        clientIdentifier: phoneE164,
                        content: bubble.content,
                        replyToExternalId: bubble.replyToExternalId,
                    });
                    bubbleContentAtFailure = undefined;

                    const presenciaMsg = await this.messageRepo.create(conversationId, {
                        sender: 'presencia',
                        channel,
                        contentText: bubble.content,
                        metadata: {
                            externalId: sendResult.messageId ?? undefined,
                            replyToExternalId: bubble.replyToExternalId,
                        },
                    });
                    this.wsGateway.emitNewMessage(
                        tenantId,
                        toNewMessagePayload(conversationId, presenciaMsg),
                    );
                    this.domainEventEmitter.emit({
                        type: 'MESSAGE_OUTBOUND_AI',
                        tenantId,
                        conversationId,
                        contactId,
                        occurredAt: new Date(),
                        payload: {
                            intent: 'unknown',
                            contentLength: bubble.content.length,
                        },
                        source: 'PRESENCIA',
                    });
                }

                await this.prisma.contact.update({
                    where: { id: contactId },
                    data: { lastOutboundAt: new Date(), lastMessageAt: new Date() },
                });
            } finally {
                // Geração e envio terminaram — libera a conversa já. A folga
                // offline + setOnlinePresence('unavailable') é só cosmética e
                // não pode segurar o lock (se travar na rede, prenderia a
                // conversa até o TTL de GEN_LOCK_TTL_S).
                await releaseGenLock();
                await this.sleep(WhatsAppInboundMessageService.OFFLINE_GRACE_MS);
                await whatsappProvider.setOnlinePresence(tenantId, phoneE164, 'unavailable');
            }
        } catch (asyncError) {
            const bubbleSuffix =
                bubbleContentAtFailure !== undefined
                    ? ` | bolha com falha de envio (${bubbleContentAtFailure.length} chars): "${bubbleContentAtFailure.slice(0, 200)}${bubbleContentAtFailure.length > 200 ? '…' : ''}"`
                    : '';
            this.logger.error(
                `[WEBHOOK_ASYNC_ERROR]: Failed to process async webhook loop: ${
                    asyncError instanceof Error ? asyncError.message : String(asyncError)
                }${bubbleSuffix}`,
                asyncError instanceof Error ? asyncError.stack : undefined,
            );
        } finally {
            // Rede de segurança: cobre os caminhos que saem antes do finally
            // interno (aborto por rajada mais nova, throw antes da geração).
            await releaseGenLock();
        }
    }
}
