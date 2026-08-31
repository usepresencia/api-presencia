import { UnprocessableEntityException } from '@nestjs/common';
import { ChatController } from './chat.controller';
import type { Conversation } from '../domain/conversation.types';

describe('ChatController.postConversationMessage - janela de 24h', () => {
    const tenantId = 't1';
    const conversationId = 'conv1';
    const contactId = 'contact1';

    function buildConversation(overrides: Partial<Conversation> = {}): Conversation {
        return {
            id: conversationId,
            tenantId,
            clientIdentifier: '5511999999999',
            channel: 'whatsapp',
            contactId,
            autoReplyEnabled: false,
            presenciaEnabled: false,
            createdAt: new Date('2026-01-01T00:00:00Z'),
            updatedAt: new Date('2026-01-01T00:00:00Z'),
            ...overrides,
        };
    }

    function buildController(options: {
        lastInboundAt: Date | null;
        connectionProvider?: string | null;
        sendMessage?: ReturnType<typeof vi.fn>;
        conversation?: Conversation;
    }) {
        const conversation = options.conversation ?? buildConversation();

        const conversationRepo = {
            findById: vi.fn().mockResolvedValue(conversation),
        };
        const conversationStateRepo = {
            findByConversationId: vi.fn().mockResolvedValue(null),
            upsert: vi.fn().mockResolvedValue(undefined),
        };
        const messageRepo = {
            create: vi.fn().mockResolvedValue({
                id: 'msg1',
                conversationId,
                sender: 'professional',
                channel: 'whatsapp',
                contentText: 'oi',
                createdAt: new Date('2026-01-01T00:00:00Z'),
            }),
        };
        // Fix (revisão do branch): a Task 9 passou a ler sendResult.messageId no
        // caminho do profissional — o mock precisa devolver um objeto com esse
        // formato (não undefined), senão TypeError cai no catch-all genérico.
        const sendMessage =
            options.sendMessage ?? vi.fn().mockResolvedValue({ messageId: 'wamid.mock' });
        const provider = { channel: 'whatsapp', sendMessage };
        const channelRegistry = {
            get: vi
                .fn()
                .mockReturnValue(
                    options.connectionProvider === undefined || options.connectionProvider !== null
                        ? provider
                        : provider,
                ),
        };
        const wsGateway = { emitNewMessage: vi.fn() };
        const domainEventEmitter = { emit: vi.fn() };
        const prisma = {
            contact: {
                findUnique: vi
                    .fn()
                    .mockResolvedValue(
                        options.lastInboundAt !== undefined
                            ? { lastInboundAt: options.lastInboundAt }
                            : null,
                    ),
            },
        };
        const whatsappConnectionRepo = {
            findDefaultByTenantId: vi
                .fn()
                .mockResolvedValue(
                    options.connectionProvider === null
                        ? null
                        : { provider: options.connectionProvider ?? 'meta_cloud' },
                ),
        };
        // Bonus fix (revisão do branch): handleIncomingMessage (usado no caminho
        // fromProfessional === false) faltava no mock, causando TypeError
        // "is not a function" — pré-existente, não relacionado a esta feature,
        // mas barato de fechar pra deixar a suíte 100% verde.
        const presenciaService = {
            processMessage: vi.fn(),
            handleIncomingMessage: vi.fn().mockResolvedValue(''),
        };

        const controller = new ChatController(
            presenciaService as never,
            conversationRepo as never,
            conversationStateRepo as never,
            messageRepo as never,
            wsGateway as never,
            channelRegistry as never,
            domainEventEmitter as never,
            prisma as never,
            whatsappConnectionRepo as never,
        );

        return {
            controller,
            conversationRepo,
            conversationStateRepo,
            messageRepo,
            sendMessage,
            channelRegistry,
        };
    }

    it('1. janela expirada e sem template: lança UnprocessableEntityException e não persiste nem envia', async () => {
        const { controller, messageRepo, sendMessage } = buildController({
            lastInboundAt: new Date('2026-01-01T00:00:00Z'), // > 24h atrás de "agora" do teste
        });

        await expect(
            controller.postConversationMessage(
                { tenantId, userId: 'u1', role: 'ADMIN' },
                conversationId,
                { contentText: 'oi', fromProfessional: true } as never,
            ),
        ).rejects.toThrow(UnprocessableEntityException);

        expect(messageRepo.create).not.toHaveBeenCalled();
        expect(sendMessage).not.toHaveBeenCalled();
    });

    it('2. janela expirada com templateName: envia com template e persiste depois', async () => {
        const { controller, messageRepo, sendMessage } = buildController({
            lastInboundAt: new Date('2026-01-01T00:00:00Z'),
        });

        const result = await controller.postConversationMessage(
            { tenantId, userId: 'u1', role: 'ADMIN' },
            conversationId,
            {
                contentText: 'oi',
                fromProfessional: true,
                templateName: 'boas_vindas',
                templateLanguage: 'pt_BR',
            } as never,
        );

        expect(result).toEqual({ contentText: '' });
        expect(sendMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                tenantId,
                clientIdentifier: '5511999999999',
                content: 'oi',
                templateName: 'boas_vindas',
                templateLanguage: 'pt_BR',
            }),
        );
        expect(messageRepo.create).toHaveBeenCalled();
        const sendOrder = sendMessage.mock.invocationCallOrder[0];
        const createOrder = messageRepo.create.mock.invocationCallOrder[0];
        expect(sendOrder).toBeLessThan(createOrder);
    });

    it('3. janela aberta (lastInboundAt há 1h): envio livre funciona, envia antes de persistir', async () => {
        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
        const { controller, messageRepo, sendMessage } = buildController({
            lastInboundAt: oneHourAgo,
        });

        const result = await controller.postConversationMessage(
            { tenantId, userId: 'u1', role: 'ADMIN' },
            conversationId,
            { contentText: 'oi', fromProfessional: true } as never,
        );

        expect(result).toEqual({ contentText: '' });
        expect(sendMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                tenantId,
                clientIdentifier: '5511999999999',
                content: 'oi',
            }),
        );
        expect(messageRepo.create).toHaveBeenCalled();
        const sendOrder = sendMessage.mock.invocationCallOrder[0];
        const createOrder = messageRepo.create.mock.invocationCallOrder[0];
        expect(sendOrder).toBeLessThan(createOrder);
    });

    it('4. conexão com provider diferente de meta_cloud: sem restrição de janela', async () => {
        const { controller, messageRepo, sendMessage } = buildController({
            lastInboundAt: new Date('2026-01-01T00:00:00Z'),
            connectionProvider: 'evolution',
        });

        const result = await controller.postConversationMessage(
            { tenantId, userId: 'u1', role: 'ADMIN' },
            conversationId,
            { contentText: 'oi', fromProfessional: true } as never,
        );

        expect(result).toEqual({ contentText: '' });
        expect(sendMessage).toHaveBeenCalled();
        expect(messageRepo.create).toHaveBeenCalled();
    });

    it('4b. sem conexão default: sem restrição de janela', async () => {
        const { controller, messageRepo, sendMessage } = buildController({
            lastInboundAt: new Date('2026-01-01T00:00:00Z'),
            connectionProvider: null,
        });

        const result = await controller.postConversationMessage(
            { tenantId, userId: 'u1', role: 'ADMIN' },
            conversationId,
            { contentText: 'oi', fromProfessional: true } as never,
        );

        expect(result).toEqual({ contentText: '' });
        expect(sendMessage).toHaveBeenCalled();
        expect(messageRepo.create).toHaveBeenCalled();
    });

    it('5. falha do sendMessage: nada é persistido', async () => {
        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
        const sendMessage = vi.fn().mockRejectedValue(new Error('meta rejeitou'));
        const { controller, messageRepo } = buildController({
            lastInboundAt: oneHourAgo,
            sendMessage,
        });

        const result = await controller.postConversationMessage(
            { tenantId, userId: 'u1', role: 'ADMIN' },
            conversationId,
            { contentText: 'oi', fromProfessional: true } as never,
        );

        // O controller captura o erro no catch e retorna mensagem amigável
        expect(result.contentText).toContain('problema técnico');
        expect(messageRepo.create).not.toHaveBeenCalled();
    });

    it('mantém fluxo atual para fromProfessional === false (simulação de cliente)', async () => {
        const { controller, messageRepo, sendMessage } = buildController({
            lastInboundAt: new Date('2026-01-01T00:00:00Z'), // janela expirada, mas não deve importar
        });

        const result = await controller.postConversationMessage(
            { tenantId, userId: 'u1', role: 'ADMIN' },
            conversationId,
            { contentText: 'oi', fromProfessional: false } as never,
        );

        expect(result).toEqual({ contentText: '' });
        expect(messageRepo.create).toHaveBeenCalled();
        expect(sendMessage).toHaveBeenCalled();
    });
});

describe('ChatController.remove (apagar conversa)', () => {
    const tenantId = 't1';
    const conversationId = 'conv1';

    function buildConversation(overrides: Partial<Conversation> = {}): Conversation {
        return {
            id: conversationId,
            tenantId,
            clientIdentifier: '5511999999999',
            channel: 'whatsapp',
            contactId: 'contact1',
            autoReplyEnabled: true,
            presenciaEnabled: true,
            createdAt: new Date('2026-01-01T00:00:00Z'),
            updatedAt: new Date('2026-01-01T00:00:00Z'),
            ...overrides,
        };
    }

    it('soft-deleta a conversa quando ela existe e pertence ao tenant', async () => {
        const conversationRepo = {
            findById: vi.fn().mockResolvedValue(buildConversation()),
            softDelete: vi.fn().mockResolvedValue(undefined),
        };
        const controller = new ChatController(
            {} as never,
            conversationRepo as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
        );

        await controller.remove({ tenantId }, conversationId);

        expect(conversationRepo.softDelete).toHaveBeenCalledWith(conversationId);
    });

    it('lança NotFoundException se a conversa não existe ou não é do tenant', async () => {
        const conversationRepo = {
            findById: vi.fn().mockResolvedValue(null),
            softDelete: vi.fn(),
        };
        const controller = new ChatController(
            {} as never,
            conversationRepo as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
        );

        await expect(controller.remove({ tenantId }, conversationId)).rejects.toThrow(
            'Conversation not found',
        );
        expect(conversationRepo.softDelete).not.toHaveBeenCalled();
    });

    it('lança NotFoundException se a conversa é de outro tenant', async () => {
        const conversationRepo = {
            findById: vi.fn().mockResolvedValue(buildConversation({ tenantId: 'other-tenant' })),
            softDelete: vi.fn(),
        };
        const controller = new ChatController(
            {} as never,
            conversationRepo as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
        );

        await expect(controller.remove({ tenantId }, conversationId)).rejects.toThrow(
            'Conversation not found',
        );
        expect(conversationRepo.softDelete).not.toHaveBeenCalled();
    });
});
