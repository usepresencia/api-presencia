import { describe, it, expect, vi } from 'vitest';
import { PresenciaService } from './presencia.service';
import { FactualGroundingService } from './guards/factual-grounding.service';

type ChatResponse = {
    content: string;
    toolCalls?: { id: string; name: string; arguments: unknown }[];
};

const POLICY = {
    id: 'pol-1',
    tenantId: 'tenant-1',
    businessContext: null,
    operational: null,
    content: null,
} as never;

const PROFILE = { toneAdjustmentsByIntent: {} } as never;

export const baseParams = {
    tenantId: 'tenant-1',
    conversationId: 'conv-1',
    clientIdentifier: '5545999999999',
    channel: 'whatsapp' as const,
    contentText: 'Quanto custa?',
};

export function makeService(overrides: { intent?: string; chat?: ChatResponse[] } = {}) {
    const chatQueue = [...(overrides.chat ?? [{ content: 'Oi! Como posso ajudar?' }])];
    const deps = {
        getPresenciaLevel: { getPresenciaLevel: vi.fn().mockResolvedValue('basic') },
        personalityResolver: { getActiveProfile: vi.fn().mockResolvedValue(PROFILE) },
        intentDetector: { detect: vi.fn().mockResolvedValue(overrides.intent ?? 'inquiry') },
        aiProvider: {
            chat: vi.fn().mockImplementation(async () => chatQueue.shift() ?? { content: '' }),
        },
        conversationRepo: {
            findById: vi.fn().mockResolvedValue({ id: 'conv-1', contactId: null }),
            updatePresenciaEnabled: vi.fn(),
        },
        messageRepo: {
            findManyByConversationId: vi.fn().mockResolvedValue([]),
            create: vi.fn(),
            findByConversationIdAndExternalId: vi.fn(),
        },
        conversationStateRepo: {
            findByConversationId: vi.fn().mockResolvedValue(null),
            upsert: vi.fn(),
        },
        domainEventEmitter: { emit: vi.fn() },
        prisma: {},
        llmMetrics: {
            recordHallucinationBlocked: vi.fn(),
            recordGroundingRetry: vi.fn(),
            recordGuardBlockedRequest: vi.fn(),
            recordGuardBlockedResponse: vi.fn(),
        },
        guardPolicyService: { getPolicyFor: vi.fn().mockReturnValue({}) },
        contentGuard: { evaluateUserRequest: vi.fn().mockReturnValue({ decision: 'allow' }) },
        contentPostGuard: { validateLLMResponse: vi.fn().mockReturnValue({ ok: true }) },
        policiesService: { get: vi.fn().mockResolvedValue(POLICY) },
        stateManager: { flushTurnAccumulator: vi.fn() },
        securityService: { validateUserMessage: vi.fn().mockReturnValue({ isSecure: true }) },
        historyService: {
            toChatMessages: vi.fn().mockReturnValue([{ role: 'user', content: 'Quanto custa?' }]),
        },
        toolsExecutor: {
            executeWithRetry: vi
                .fn()
                .mockResolvedValue({ status: 'success', data: '{"price":"R$ 50,00"}' }),
        },
        promptBuilder: {
            buildSystemSegments: vi
                .fn()
                .mockReturnValue([{ text: 'estável', cacheable: true }, { text: 'volátil' }]),
            buildGroundingReference: vi.fn().mockReturnValue([]),
        },
        tenantContextService: {
            getTenantContext: vi
                .fn()
                .mockResolvedValue({ tenantName: 'Demo', supervisorName: 'Ana' }),
        },
        textRedaction: { redactAll: vi.fn((s: string) => s) },
        wsGateway: { emitPresenciaStatusChange: vi.fn() },
        escalationOrchestrator: {
            execute: vi.fn().mockResolvedValue({ escalated: true, message: 'ESCALATION_REPLY' }),
        },
        redis: { throttledIncr: vi.fn().mockResolvedValue(1) },
        postLlmGuard: {
            validateResponse: vi.fn(async (response: string) => ({
                isSanitized: false,
                issues: [],
                response,
            })),
        },
        factualGrounding: new FactualGroundingService(),
        config: { get: vi.fn().mockReturnValue(undefined) },
        ouvidoriaBridge: { handleIncomingMessage: vi.fn() },
    };

    const service = new PresenciaService(
        deps.getPresenciaLevel as never,
        deps.personalityResolver as never,
        deps.intentDetector as never,
        deps.aiProvider as never,
        deps.conversationRepo as never,
        deps.messageRepo as never,
        deps.conversationStateRepo as never,
        deps.domainEventEmitter as never,
        deps.prisma as never,
        deps.llmMetrics as never,
        deps.guardPolicyService as never,
        deps.contentGuard as never,
        deps.contentPostGuard as never,
        deps.policiesService as never,
        deps.stateManager as never,
        deps.securityService as never,
        deps.historyService as never,
        deps.toolsExecutor as never,
        deps.promptBuilder as never,
        deps.tenantContextService as never,
        deps.textRedaction as never,
        deps.wsGateway as never,
        deps.escalationOrchestrator as never,
        deps.redis as never,
        deps.postLlmGuard as never,
        deps.factualGrounding as never,
        deps.config as never,
        deps.ouvidoriaBridge as never,
    );

    return { service, deps };
}

const toolCall = (name: string, args: unknown = {}, id = `tc-${name}`) => ({
    id,
    name,
    arguments: args,
});

describe('PresenciaService.processMessage (caracterização)', () => {
    it('resposta direta sem tool e sem dado concreto', async () => {
        const { service, deps } = makeService({
            intent: 'greeting',
            chat: [{ content: 'Oi! Como posso ajudar?' }],
        });
        await expect(service.processMessage(baseParams)).resolves.toBe('Oi! Como posso ajudar?');
        expect(deps.aiProvider.chat).toHaveBeenCalledTimes(1);
        expect(deps.escalationOrchestrator.execute).not.toHaveBeenCalled();
    });

    it('tool e depois resposta final ancorada no resultado', async () => {
        const { service, deps } = makeService({
            chat: [
                { content: '', toolCalls: [toolCall('list_services')] },
                { content: 'A lavagem sai por R$ 50,00.' },
            ],
        });
        await expect(service.processMessage(baseParams)).resolves.toBe(
            'A lavagem sai por R$ 50,00.',
        );
        expect(deps.toolsExecutor.executeWithRetry).toHaveBeenCalledTimes(1);
        expect(deps.escalationOrchestrator.execute).not.toHaveBeenCalled();
    });

    it('dado concreto sem tool reprova o grounding e escala', async () => {
        const { service, deps } = makeService({
            intent: 'greeting',
            chat: [
                { content: 'A lavagem sai por R$ 50,00.' },
                { content: 'A lavagem sai por R$ 50,00.' },
            ],
        });
        await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
        expect(deps.escalationOrchestrator.execute).toHaveBeenCalledWith(
            expect.objectContaining({ trigger: 'hallucination_detected' }),
        );
        expect(deps.llmMetrics.recordHallucinationBlocked).toHaveBeenCalledWith(
            'tenant-1',
            'factual_grounding',
        );
    });

    it('orquestrador que não escala devolve o conteúdo reprovado (comportamento atual)', async () => {
        const { service, deps } = makeService({
            intent: 'greeting',
            chat: [
                { content: 'A lavagem sai por R$ 50,00.' },
                { content: 'A lavagem sai por R$ 50,00.' },
            ],
        });
        deps.escalationOrchestrator.execute.mockResolvedValue({ escalated: false });
        await expect(service.processMessage(baseParams)).resolves.toBe(
            'A lavagem sai por R$ 50,00.',
        );
    });

    it('afirmação de ação sem tool de ação escala', async () => {
        const { service, deps } = makeService({
            intent: 'greeting',
            chat: [
                { content: 'Prontinho, agendei pra você!' },
                { content: 'Prontinho, agendei pra você!' },
            ],
        });
        await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
        expect(deps.escalationOrchestrator.execute).toHaveBeenCalledWith(
            expect.objectContaining({ trigger: 'hallucination_detected' }),
        );
    });

    it('reply_to_message gera respostas citadas e anexa o texto livre final', async () => {
        const { service, deps } = makeService({
            intent: 'greeting',
            chat: [
                {
                    content: '',
                    toolCalls: [
                        toolCall('reply_to_message', { messageIndex: 1, content: 'Oi, tudo bem?' }),
                    ],
                },
            ],
        });
        deps.messageRepo.findManyByConversationId.mockResolvedValue([
            { sender: 'client', contentText: 'Oi', metadata: { externalId: 'wamid-1' } },
            { sender: 'client', contentText: 'Quanto custa?', metadata: { externalId: 'wamid-2' } },
        ]);
        await expect(service.processMessage(baseParams)).resolves.toBe(
            '---REPLY:wamid-1---\nOi, tudo bem?',
        );
        expect(deps.escalationOrchestrator.execute).not.toHaveBeenCalled();
    });

    it('estourar MAX_TOOL_ITERATIONS escala com tool_loop_exhausted', async () => {
        const loop = { content: '', toolCalls: [toolCall('list_services')] };
        const { service, deps } = makeService({ chat: [loop, loop, loop, loop, loop, loop] });
        await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
        expect(deps.escalationOrchestrator.execute).toHaveBeenCalledWith(
            expect.objectContaining({ trigger: 'tool_loop_exhausted' }),
        );
    });
});

describe('trava de ferramenta por intenção', () => {
    it.each(['booking', 'reschedule', 'cancel', 'confirmation', 'inquiry'])(
        '%s força tool na primeira chamada e libera nas seguintes',
        async intent => {
            const { service, deps } = makeService({
                intent,
                chat: [
                    { content: '', toolCalls: [toolCall('list_services')] },
                    { content: 'A lavagem sai por R$ 50,00.' },
                ],
            });
            await service.processMessage(baseParams);
            expect(deps.aiProvider.chat.mock.calls[0][0].toolChoice).toBe('any');
            expect(deps.aiProvider.chat.mock.calls[1][0].toolChoice).toBe('auto');
        },
    );

    it.each(['greeting', 'farewell', 'other'])('%s nunca força tool', async intent => {
        const { service, deps } = makeService({ intent, chat: [{ content: 'Oi!' }] });
        await service.processMessage(baseParams);
        expect(deps.aiProvider.chat.mock.calls[0][0].toolChoice).toBe('auto');
    });
});
