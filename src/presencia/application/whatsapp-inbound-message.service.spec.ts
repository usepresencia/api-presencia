import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { WhatsAppInboundMessageService } from './whatsapp-inbound-message.service';
import type { ChannelProviderRegistry } from './channel-provider.registry';
import type { PresenciaService } from './presencia.service';
import type { DomainEventEmitterService } from './events/domain-event-emitter.service';
import type { PresenciaWebSocketGateway } from '../presentation/websocket.gateway';
import type { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { RedisService } from '@/shared/infrastructure/cache/redis.service';
import type { IMessageRepository } from '../domain/message.repository.interface';
import type { NormalizedIncomingMessage } from '../domain/messaging-channel.provider';

function buildNormalized(
    overrides: Partial<NormalizedIncomingMessage> = {},
): NormalizedIncomingMessage {
    return {
        tenantId: 'tenant_1',
        connectionId: 'conn_1',
        clientIdentifier: '+5511999999999',
        contentText: 'oi',
        channel: 'whatsapp',
        metadata: { externalId: 'wamid_1', profileName: 'Fulano' },
        ...overrides,
    };
}

describe('WhatsAppInboundMessageService', () => {
    let service: WhatsAppInboundMessageService;
    let provider: {
        sendMessage: ReturnType<typeof vi.fn>;
        sendTypingIndicator: ReturnType<typeof vi.fn>;
        markAsRead: ReturnType<typeof vi.fn>;
        setOnlinePresence: ReturnType<typeof vi.fn>;
    };
    let channelRegistry: { get: ReturnType<typeof vi.fn> };
    let presenciaService: { handleIncomingMessage: ReturnType<typeof vi.fn> };
    let domainEventEmitter: { emit: ReturnType<typeof vi.fn> };
    let wsGateway: {
        emitNewMessage: ReturnType<typeof vi.fn>;
        emitConversationUpdated: ReturnType<typeof vi.fn>;
    };
    let prisma: {
        contact: {
            findUnique: ReturnType<typeof vi.fn>;
            create: ReturnType<typeof vi.fn>;
            update: ReturnType<typeof vi.fn>;
        };
        conversation: {
            findUnique: ReturnType<typeof vi.fn>;
            create: ReturnType<typeof vi.fn>;
            update: ReturnType<typeof vi.fn>;
        };
    };
    let redis: {
        set: ReturnType<typeof vi.fn>;
        get: ReturnType<typeof vi.fn>;
        setNx: ReturnType<typeof vi.fn>;
        del: ReturnType<typeof vi.fn>;
    };
    let messageRepo: { create: ReturnType<typeof vi.fn> };

    const contact = { id: 'contact_1', deletedAt: null, name: null };
    const conversation = {
        id: 'conv_1',
        contactId: 'contact_1',
        channel: 'whatsapp',
        clientIdentifier: '+5511999999999',
        connectionId: 'conn_1',
        autoReplyEnabled: true,
        presenciaEnabled: true,
    };

    beforeEach(() => {
        vi.useFakeTimers();
        provider = {
            sendMessage: vi.fn().mockResolvedValue({ messageId: 'wamid_out' }),
            sendTypingIndicator: vi.fn().mockResolvedValue(undefined),
            markAsRead: vi.fn().mockResolvedValue(undefined),
            setOnlinePresence: vi.fn().mockResolvedValue(undefined),
        };
        channelRegistry = { get: vi.fn().mockReturnValue(provider) };
        presenciaService = {
            handleIncomingMessage: vi.fn().mockResolvedValue('Olá! Como posso ajudar?'),
        };
        domainEventEmitter = { emit: vi.fn() };
        wsGateway = { emitNewMessage: vi.fn(), emitConversationUpdated: vi.fn() };
        prisma = {
            contact: {
                findUnique: vi.fn().mockResolvedValue(contact),
                create: vi.fn().mockResolvedValue(contact),
                update: vi.fn().mockResolvedValue(contact),
            },
            conversation: {
                findUnique: vi.fn().mockResolvedValue(conversation),
                create: vi.fn().mockResolvedValue(conversation),
                update: vi.fn().mockResolvedValue(conversation),
            },
        };
        redis = {
            set: vi.fn().mockResolvedValue(undefined),
            get: vi.fn(),
            // setNx real: cria a chave só se ainda não existe. Primeira entrega
            // devolve true; enquanto a chave viver, devolve false. Guarda o
            // valor pra simular o `get` (usado no lock de geração pra saber
            // qual burstTimestamp o worker que segura o lock está processando).
            setNx: vi.fn().mockImplementation(async (key: string, value: string) => {
                const store = ((
                    redis as unknown as { __nxStore?: Map<string, string> }
                ).__nxStore ??= new Map<string, string>());
                if (store.has(key)) return false;
                store.set(key, value);
                return true;
            }),
            del: vi.fn().mockImplementation(async (key: string) => {
                (redis as unknown as { __nxStore?: Map<string, string> }).__nxStore?.delete(key);
            }),
        };
        // get de chave de lock (`presencia:gen:*`) devolve o valor gravado pelo
        // setNx; o debounceKey continua usando o __lastSet legado abaixo.
        redis.get.mockImplementation(async (key: string) => {
            const store = (redis as unknown as { __nxStore?: Map<string, string> }).__nxStore;
            if (store?.has(key)) return store.get(key) ?? null;
            return (redis as unknown as { __lastSet?: string }).__lastSet ?? null;
        });
        // O service grava o timestamp via redis.set; o teste captura o valor pra devolver no get
        redis.set.mockImplementation(async (_key: string, value: string) => {
            (redis as unknown as { __lastSet: string }).__lastSet = value;
        });
        messageRepo = {
            create: vi
                .fn()
                .mockImplementation((_convId: string, data: Record<string, unknown>) =>
                    Promise.resolve({ id: 'msg_1', createdAt: new Date(), ...data }),
                ),
        };
        const config = { get: () => undefined } as unknown as ConfigService;
        service = new WhatsAppInboundMessageService(
            presenciaService as unknown as PresenciaService,
            channelRegistry as unknown as ChannelProviderRegistry,
            wsGateway as unknown as PresenciaWebSocketGateway,
            prisma as unknown as PrismaService,
            domainEventEmitter as unknown as DomainEventEmitterService,
            redis as unknown as RedisService,
            config,
            messageRepo as unknown as IMessageRepository,
        );
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('cria contato e conversa novos, persiste a mensagem do cliente e grava connectionId', async () => {
        prisma.contact.findUnique.mockResolvedValue(null);
        prisma.conversation.findUnique.mockResolvedValue(null);
        prisma.contact.create.mockResolvedValueOnce(contact);
        prisma.conversation.create.mockResolvedValueOnce({
            ...conversation,
            autoReplyEnabled: false,
        });

        await service.ingest(buildNormalized());

        expect(prisma.contact.create).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ tenantId: 'tenant_1' }) }),
        );
        expect(prisma.conversation.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    connectionId: 'conn_1',
                    clientIdentifier: '+5511999999999',
                }),
            }),
        );
        expect(domainEventEmitter.emit).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'CONTACT_CREATED' }),
        );
        expect(messageRepo.create).toHaveBeenCalledWith(
            'conv_1',
            expect.objectContaining({ sender: 'client', contentText: 'oi' }),
        );
        expect(wsGateway.emitNewMessage).toHaveBeenCalled();
    });

    it('atualiza connectionId da conversa existente pra refletir a mensagem mais recente', async () => {
        prisma.conversation.findUnique.mockResolvedValueOnce({
            ...conversation,
            connectionId: 'conn_old',
        });

        await service.ingest(buildNormalized({ connectionId: 'conn_new' }));

        expect(prisma.conversation.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'conv_1' },
                data: expect.objectContaining({ connectionId: 'conn_new' }),
            }),
        );
    });

    it('toca updatedAt mesmo quando nenhum outro campo muda (conversa já estabelecida recebendo mais uma mensagem)', async () => {
        // conversation (default do teste) já bate com contactId/connectionId/channel
        // da mensagem normalizada — nenhum dos branches de "field sync" deveria
        // disparar, mas updatedAt precisa ser tocado mesmo assim (é o que ordena
        // a lista de conversas; deixou de ser automático via @updatedAt).
        await service.ingest(buildNormalized());

        expect(prisma.conversation.update).toHaveBeenCalledWith({
            where: { id: 'conv_1' },
            data: { updatedAt: expect.any(Date) },
        });
    });

    it('ressuscita (deletedAt: null) uma conversa soft-deletada quando o cliente escreve de novo', async () => {
        prisma.conversation.findUnique.mockResolvedValueOnce({
            ...conversation,
            deletedAt: new Date('2026-01-01T00:00:00Z'),
        });

        await service.ingest(buildNormalized());

        expect(prisma.conversation.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'conv_1' },
                data: expect.objectContaining({ deletedAt: null }),
            }),
        );
    });

    it('não processa resposta da IA quando autoReplyEnabled é false', async () => {
        prisma.conversation.findUnique.mockResolvedValueOnce({
            ...conversation,
            autoReplyEnabled: false,
        });
        // ingest() sempre toca updatedAt (atividade real de mensagem) mesmo
        // quando nenhum outro campo muda — o mock precisa preservar
        // autoReplyEnabled: false, como o Prisma de verdade faria.
        prisma.conversation.update.mockResolvedValueOnce({
            ...conversation,
            autoReplyEnabled: false,
        });

        await service.ingest(buildNormalized());
        await vi.runAllTimersAsync();

        expect(presenciaService.handleIncomingMessage).not.toHaveBeenCalled();
        expect(provider.sendMessage).not.toHaveBeenCalled();
    });

    it('processa a resposta da IA após o debounce de 5s e envia via provider.sendMessage', async () => {
        await service.ingest(buildNormalized());
        await vi.advanceTimersByTimeAsync(5000);
        await vi.advanceTimersByTimeAsync(10000); // reação + digitação simuladas

        expect(presenciaService.handleIncomingMessage).toHaveBeenCalledWith(
            expect.objectContaining({ tenantId: 'tenant_1', conversationId: 'conv_1' }),
        );
        expect(provider.sendMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                tenantId: 'tenant_1',
                content: expect.stringContaining('Olá'),
            }),
        );
        expect(messageRepo.create).toHaveBeenCalledWith(
            'conv_1',
            expect.objectContaining({ sender: 'presencia' }),
        );
    });

    it('grava a chave de debounce com TTL suficiente pra sobreviver ao pior caso de retry + digitação simulada', async () => {
        // Regressão: TTL de 15s expirava antes do worker conseguir tentar de
        // novo (retry a cada 8s, até 5x) enquanto uma resposta longa anterior
        // ainda "digitava" — o follow-up era descartado como se uma mensagem
        // mais nova tivesse assumido, mas não havia nenhuma. Ver GEN_LOCK_RETRY_MS/
        // GEN_LOCK_MAX_RETRIES: o TTL precisa cobrir 5000 + 5*8000 = 45000ms com folga.
        await service.ingest(buildNormalized());

        expect(redis.set).toHaveBeenCalledWith(
            'debounce:burst:conv_1',
            expect.any(String),
            expect.any(Number),
        );
        const ttlArg = redis.set.mock.calls[0][2] as number;
        expect(ttlArg).toBeGreaterThanOrEqual(60);
    });

    it('marca como lida e envia o indicador de digitação com o clientIdentifier (não mais vazio)', async () => {
        await service.ingest(buildNormalized());
        await vi.advanceTimersByTimeAsync(5000);
        await vi.advanceTimersByTimeAsync(10000);

        expect(provider.markAsRead).toHaveBeenCalledWith('tenant_1', '+5511999999999', 'wamid_1');
        expect(provider.sendTypingIndicator).toHaveBeenCalledWith(
            'tenant_1',
            '+5511999999999',
            'wamid_1',
            expect.any(Number),
        );
    });

    it('marca online no início da resposta e volta offline após a folga, mesmo se der erro no meio', async () => {
        await service.ingest(buildNormalized());
        await vi.advanceTimersByTimeAsync(5000);

        expect(provider.setOnlinePresence).toHaveBeenCalledWith(
            'tenant_1',
            '+5511999999999',
            'available',
        );
        expect(provider.setOnlinePresence).not.toHaveBeenCalledWith(
            'tenant_1',
            '+5511999999999',
            'unavailable',
        );

        await vi.advanceTimersByTimeAsync(10000); // reação + digitação + envio
        expect(provider.setOnlinePresence).not.toHaveBeenCalledWith(
            'tenant_1',
            '+5511999999999',
            'unavailable',
        );

        await vi.advanceTimersByTimeAsync(8000); // folga antes de marcar offline
        expect(provider.setOnlinePresence).toHaveBeenCalledWith(
            'tenant_1',
            '+5511999999999',
            'unavailable',
        );
    });

    it('volta offline mesmo quando o sendMessage falha no meio da resposta', async () => {
        provider.sendMessage.mockRejectedValueOnce(new Error('evolution fora do ar'));

        await service.ingest(buildNormalized());
        await vi.advanceTimersByTimeAsync(23000); // debounce + reação + digitação + folga

        expect(provider.setOnlinePresence).toHaveBeenCalledWith(
            'tenant_1',
            '+5511999999999',
            'unavailable',
        );
    });

    it('não espera setOnlinePresence/markAsRead responderem antes de seguir o fluxo (fire-and-forget)', async () => {
        // Promises que nunca resolvem — se o código ainda desse `await` nelas,
        // a pipeline travaria e handleIncomingMessage nunca seria chamado.
        provider.setOnlinePresence.mockReturnValue(new Promise(() => {}));
        provider.markAsRead.mockReturnValue(new Promise(() => {}));

        await service.ingest(buildNormalized());
        await vi.advanceTimersByTimeAsync(5000);
        await vi.advanceTimersByTimeAsync(10000);

        expect(presenciaService.handleIncomingMessage).toHaveBeenCalled();
        expect(provider.sendMessage).toHaveBeenCalled();
    });

    it('aborta o processamento se uma rajada mais recente sobrescreveu o timestamp no Redis', async () => {
        await service.ingest(buildNormalized());
        // Simula uma segunda mensagem chegando antes do debounce completar
        (redis as unknown as { __lastSet: string }).__lastSet = 'outro-timestamp';
        await vi.advanceTimersByTimeAsync(5000);
        await vi.advanceTimersByTimeAsync(10000);

        expect(presenciaService.handleIncomingMessage).not.toHaveBeenCalled();
    });

    it('ignora entrega duplicada do mesmo externalId (idempotência de webhook)', async () => {
        // Meta e Evolution reentregam o mesmo evento (retry por lentidão do
        // endpoint, MESSAGES_UPSERT repetido). A segunda entrega não pode criar
        // outra mensagem do cliente nem disparar uma resposta extra da IA.
        await service.ingest(buildNormalized());
        await service.ingest(buildNormalized());
        await vi.advanceTimersByTimeAsync(30000);

        const clientCreates = messageRepo.create.mock.calls.filter(
            ([, data]) => (data as { sender?: string }).sender === 'client',
        );
        expect(clientCreates).toHaveLength(1);
        expect(presenciaService.handleIncomingMessage).toHaveBeenCalledTimes(1);
        expect(provider.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('processa normalmente duas mensagens distintas (externalId diferente) na mesma conversa', async () => {
        await service.ingest(buildNormalized({ metadata: { externalId: 'wamid_1' } }));
        await vi.advanceTimersByTimeAsync(30000);
        await service.ingest(buildNormalized({ metadata: { externalId: 'wamid_2' } }));
        await vi.advanceTimersByTimeAsync(30000);

        expect(presenciaService.handleIncomingMessage).toHaveBeenCalledTimes(2);
    });

    it('serializa geração concorrente: colisão de burstTimestamp não gera resposta dupla', async () => {
        // Duas mensagens distintas processadas no mesmo milissegundo (fake timers
        // congelam o relógio entre os dois ingest) — burstTimestamp colide e o
        // debounce deixa os dois workers passarem. O lock de geração por conversa
        // tem que serializar: quem não pega o lock e não é mais novo que o
        // holder, aborta.
        await service.ingest(buildNormalized({ metadata: { externalId: 'colide_a' } }));
        await service.ingest(buildNormalized({ metadata: { externalId: 'colide_b' } }));
        await vi.runAllTimersAsync();

        expect(redis.setNx).toHaveBeenCalledWith(
            'presencia:gen:conv_1',
            expect.any(String),
            expect.any(Number),
        );
        expect(presenciaService.handleIncomingMessage).toHaveBeenCalledTimes(1);
        expect(provider.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('re-arma e responde o follow-up genuíno depois que o lock de geração é liberado', async () => {
        await service.ingest(
            buildNormalized({ metadata: { externalId: 'm1' }, contentText: 'oi' }),
        );
        // worker de m1 passa o debounce (5s) e pega o lock
        await vi.advanceTimersByTimeAsync(5001);
        // follow-up chega mais novo, enquanto o worker de m1 ainda está gerando
        await service.ingest(
            buildNormalized({ metadata: { externalId: 'm2' }, contentText: 'quero imóvel' }),
        );
        await vi.runAllTimersAsync();

        expect(presenciaService.handleIncomingMessage).toHaveBeenCalledTimes(2);
        expect(presenciaService.handleIncomingMessage).toHaveBeenLastCalledWith(
            expect.objectContaining({ contentText: 'quero imóvel' }),
        );
    });

    it('libera o lock de geração mesmo quando o envio da bolha falha', async () => {
        provider.sendMessage.mockRejectedValueOnce(new Error('evolution fora do ar'));

        await service.ingest(buildNormalized({ metadata: { externalId: 'x1' } }));
        await vi.runAllTimersAsync();
        // nova rajada: o lock não pode ter ficado preso pelo worker que falhou
        await service.ingest(buildNormalized({ metadata: { externalId: 'x2' } }));
        await vi.runAllTimersAsync();

        expect(presenciaService.handleIncomingMessage).toHaveBeenCalledTimes(2);
        expect(redis.del).toHaveBeenCalledWith('presencia:gen:conv_1');
    });
});
