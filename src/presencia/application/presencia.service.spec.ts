import { describe, it, expect, vi } from 'vitest';
import { PresenciaService } from './presencia.service';
import { FactualGroundingService } from './guards/factual-grounding.service';
import { agendaNow } from '@/shared/utils/agenda-clock';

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

describe('autocorreção por nova tentativa', () => {
    it('recupera: tentativa 2 consulta a tool e o cliente recebe a resposta, sem escalar', async () => {
        const { service, deps } = makeService({
            intent: 'confirmation',
            chat: [
                { content: 'A lavagem sai por R$ 50,00.' },
                { content: '', toolCalls: [toolCall('list_services')] },
                { content: 'A lavagem sai por R$ 50,00.' },
            ],
        });
        await expect(service.processMessage(baseParams)).resolves.toBe(
            'A lavagem sai por R$ 50,00.',
        );
        expect(deps.escalationOrchestrator.execute).not.toHaveBeenCalled();
        expect(deps.llmMetrics.recordGroundingRetry).toHaveBeenCalledWith('tenant-1', 'recovered');
        const retryCall = deps.aiProvider.chat.mock.calls[1][0];
        expect(retryCall.toolChoice).toBe('any');
    });

    it('regressão 2026-09-24: horários sem tool recuperados com get_available_slots', async () => {
        const { service, deps } = makeService({
            intent: 'confirmation',
            chat: [
                { content: 'Tenho 14h, 15h ou 16h amanhã.' },
                { content: '', toolCalls: [toolCall('get_available_slots')] },
                { content: 'Tenho 9h ou 10h amanhã.' },
            ],
        });
        deps.toolsExecutor.executeWithRetry.mockResolvedValue({
            status: 'success',
            data: '{"slots":["09:00","10:00"]}',
        });
        await expect(service.processMessage(baseParams)).resolves.toBe('Tenho 9h ou 10h amanhã.');
        expect(deps.escalationOrchestrator.execute).not.toHaveBeenCalled();
    });

    it('falha de novo: escala e registra failed', async () => {
        const { service, deps } = makeService({
            intent: 'confirmation',
            chat: [{ content: 'Sai por R$ 50,00.' }, { content: 'Sai por R$ 50,00.' }],
        });
        await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
        expect(deps.llmMetrics.recordGroundingRetry).toHaveBeenCalledWith('tenant-1', 'failed');
        expect(deps.escalationOrchestrator.execute).toHaveBeenCalledTimes(1);
    });

    it('tentativa 2 que sai por outro motivo não conta como recuperada', async () => {
        const loop = { content: '', toolCalls: [toolCall('list_services')] };
        const { service, deps } = makeService({
            intent: 'confirmation',
            chat: [{ content: 'Sai por R$ 50,00.' }, loop, loop, loop, loop, loop],
        });
        await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
        expect(deps.escalationOrchestrator.execute).toHaveBeenCalledWith(
            expect.objectContaining({ trigger: 'tool_loop_exhausted' }),
        );
        expect(deps.llmMetrics.recordGroundingRetry).toHaveBeenCalledWith('tenant-1', 'failed');
    });

    it('não tenta de novo depois de uma tool de escrita', async () => {
        const { service, deps } = makeService({
            intent: 'booking',
            chat: [
                { content: '', toolCalls: [toolCall('submit_order')] },
                { content: 'Agendado! Fica R$ 99,00.' },
                { content: 'não deveria ser usado' },
            ],
        });
        await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
        expect(deps.aiProvider.chat).toHaveBeenCalledTimes(2);
        expect(deps.llmMetrics.recordGroundingRetry).toHaveBeenCalledWith('tenant-1', 'skipped');
    });

    it('não tenta de novo com menos de 10s restantes', async () => {
        const { service, deps } = makeService({ intent: 'confirmation' });
        let now = Date.now();
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        // A primeira chamada ao modelo "demora" 25s: sobram 5s do deadline de 30s.
        deps.aiProvider.chat.mockImplementationOnce(async () => {
            now += 25_000;
            return { content: 'Sai por R$ 50,00.' };
        });
        try {
            await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
        } finally {
            vi.restoreAllMocks();
        }
        expect(deps.aiProvider.chat).toHaveBeenCalledTimes(1);
        expect(deps.llmMetrics.recordGroundingRetry).toHaveBeenCalledWith('tenant-1', 'skipped');
    });

    it('a tentativa 2 parte do histórico original e leva o aviso num segmento volátil', async () => {
        const { service, deps } = makeService({
            intent: 'confirmation',
            chat: [
                { content: 'Sai por R$ 50,00.' },
                { content: '', toolCalls: [toolCall('list_services')] },
                { content: 'Sai por R$ 50,00.' },
            ],
        });
        await service.processMessage(baseParams);
        const first = deps.aiProvider.chat.mock.calls[0][0];
        const retry = deps.aiProvider.chat.mock.calls[1][0];
        expect(retry.messages).toEqual(first.messages);
        const lastSegment = retry.systemPrompt[retry.systemPrompt.length - 1];
        expect(lastSegment.cacheable).toBeUndefined();
        expect(lastSegment.text).toBe(
            'Sua resposta anterior citou r$ 50,00 sem consultar as ferramentas. Consulte as ferramentas adequadas e use apenas os dados que elas retornarem.',
        );
        expect(first.systemPrompt).toHaveLength(2);
    });

    it('orquestrador que não escala devolve o conteúdo da tentativa 2', async () => {
        const { service, deps } = makeService({
            intent: 'confirmation',
            chat: [{ content: 'Sai por R$ 50,00.' }, { content: 'Custa R$ 60,00.' }],
        });
        deps.escalationOrchestrator.execute.mockResolvedValue({ escalated: false });
        await expect(service.processMessage(baseParams)).resolves.toBe('Custa R$ 60,00.');
    });
});

describe('grounding com dados do tenant', () => {
    it('preço presente no contexto de negócio passa sem nova tentativa', async () => {
        const { service, deps } = makeService({
            intent: 'greeting',
            chat: [{ content: 'Sai por R$ 50,00.' }],
        });
        deps.promptBuilder.buildGroundingReference.mockReturnValue([
            '# CONTEXTO DE NEGÓCIO\n\nLavagem simples: R$ 50,00.',
        ]);
        await expect(service.processMessage(baseParams)).resolves.toBe('Sai por R$ 50,00.');
        expect(deps.aiProvider.chat).toHaveBeenCalledTimes(1);
        expect(deps.escalationOrchestrator.execute).not.toHaveBeenCalled();
    });

    it('horário que só existe em exemplos do prompt não passa', async () => {
        const { service, deps } = makeService({
            intent: 'greeting',
            chat: [{ content: 'Tenho 14h amanhã.' }, { content: 'Tenho 14h amanhã.' }],
        });
        deps.promptBuilder.buildSystemSegments.mockReturnValue([
            { text: 'Exemplo: Tenho 9h, 14h ou 16h amanhã', cacheable: true },
            { text: 'volátil' },
        ]);
        await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
    });
});

describe('achados da revisão final', () => {
    it('horário que só existe no contexto de negócio não passa (nova tentativa e escala)', async () => {
        const { service, deps } = makeService({
            intent: 'greeting',
            chat: [{ content: 'Tenho 9h amanhã.' }, { content: 'Tenho 9h amanhã.' }],
        });
        deps.promptBuilder.buildGroundingReference.mockReturnValue([
            '# CONTEXTO DE NEGÓCIO\n\nFuncionamos das 9h às 18h.',
        ]);
        await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
        expect(deps.llmMetrics.recordGroundingRetry).toHaveBeenCalledWith('tenant-1', 'failed');
    });

    it('tool de escrita que lançou exceção também bloqueia a nova tentativa', async () => {
        const { service, deps } = makeService({
            intent: 'booking',
            chat: [
                { content: '', toolCalls: [toolCall('submit_order')] },
                { content: 'Fica R$ 99,00.' },
                { content: 'não deveria ser usado' },
            ],
        });
        deps.toolsExecutor.executeWithRetry.mockRejectedValueOnce(
            new Error('timeout depois do insert'),
        );
        // Um erro de tool isolado não atinge o limite de escalação por tool_error (padrão 4).
        deps.escalationOrchestrator.execute.mockImplementation(
            async ({ trigger }: { trigger: string }) =>
                trigger === 'tool_error'
                    ? { escalated: false }
                    : { escalated: true, message: 'ESCALATION_REPLY' },
        );
        await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
        expect(deps.aiProvider.chat).toHaveBeenCalledTimes(2);
        expect(deps.llmMetrics.recordGroundingRetry).toHaveBeenCalledWith('tenant-1', 'skipped');
    });
});

describe('nova tentativa com a ferramenta da ação', () => {
    it('regressão 2026-09-25: "agendei" sem submit_order exige submit_order na nova tentativa', async () => {
        const { service, deps } = makeService({
            intent: 'confirmation',
            chat: [
                { content: '', toolCalls: [toolCall('list_services')] },
                { content: 'Prontinho, agendei pra terça às 15h!' },
                {
                    content: '',
                    toolCalls: [
                        toolCall('submit_order', {
                            professionalProfileId: 'p1',
                            dateTime: '2026-09-29T15:00:00.000Z',
                        }),
                    ],
                },
                { content: 'Prontinho, agendei pra terça às 15h!' },
            ],
        });
        deps.toolsExecutor.executeWithRetry.mockImplementation(async (tc: { name: string }) =>
            tc.name === 'submit_order'
                ? {
                      status: 'success',
                      data: '{"id":"appt_1","success":true,"resumo":"Agendado para terça às 15h (29/09/2026)"}',
                  }
                : { status: 'success', data: '{"services":[]}' },
        );
        await expect(service.processMessage(baseParams)).resolves.toBe(
            'Prontinho, agendei pra terça às 15h!',
        );
        const retryCall = deps.aiProvider.chat.mock.calls[2][0];
        expect(retryCall.toolChoice).toEqual({ name: 'submit_order' });
        expect(retryCall.systemPrompt[retryCall.systemPrompt.length - 1].text).toContain(
            'submit_order',
        );
        expect(deps.llmMetrics.recordGroundingRetry).toHaveBeenCalledWith('tenant-1', 'recovered');
    });

    it('submit_order recusado não respalda "agendei"', async () => {
        const { service, deps } = makeService({
            intent: 'confirmation',
            chat: [
                { content: '', toolCalls: [toolCall('submit_order')] },
                { content: 'Prontinho, agendei!' },
                { content: 'não deveria ser usado' },
            ],
        });
        deps.toolsExecutor.executeWithRetry.mockResolvedValue({
            status: 'success',
            data: '{"success":false,"error":"Horário já ocupado"}',
        });
        await expect(service.processMessage(baseParams)).resolves.toBe('ESCALATION_REPLY');
        expect(deps.llmMetrics.recordGroundingRetry).toHaveBeenCalledWith('tenant-1', 'skipped');
    });

    it.each([
        ['Confirmei seu horário!', 'confirm_appointment'],
        ['Cancelei pra você.', 'cancel_appointment'],
        ['Remarquei pra amanhã.', 'reschedule_appointment'],
    ])('"%s" exige %s', async (reply, tool) => {
        const { service, deps } = makeService({
            intent: 'greeting',
            chat: [{ content: reply }, { content: reply }],
        });
        await service.processMessage(baseParams);
        expect(deps.aiProvider.chat.mock.calls[1][0].toolChoice).toEqual({ name: tool });
    });
});

describe('catálogo do tenant', () => {
    it('passa o catálogo para o prompt e para o grounding', async () => {
        const { service, deps } = makeService({ intent: 'greeting', chat: [{ content: 'Oi!' }] });
        const catalog = [
            {
                serviceId: 'svc_1',
                name: 'Lavagem',
                durationMinutes: 60,
                price: 'R$ 50,00',
                professionalProfileId: 'prof_1',
                professionalName: 'Coleta',
                occupiesSchedule: true,
            },
        ];
        deps.tenantContextService.getTenantContext.mockResolvedValue({
            tenantName: 'Demo',
            supervisorName: 'Ana',
            catalog,
        });
        await service.processMessage(baseParams);
        expect(deps.promptBuilder.buildSystemSegments).toHaveBeenCalledWith(
            expect.objectContaining({ catalog }),
        );
        expect(deps.promptBuilder.buildGroundingReference).toHaveBeenCalledWith(
            expect.anything(),
            catalog,
        );
    });
});

describe('intenção dentro de um agendamento novo', () => {
    function setup(futureAppointments: number) {
        const { service, deps } = makeService({
            intent: 'reschedule',
            chat: [{ content: 'Entendi, prefere à tarde.' }],
        });
        deps.conversationStateRepo.findByConversationId.mockResolvedValue({
            pendingFlow: 'BOOKING',
            unknownStreak: 0,
        });
        deps.conversationRepo.findById.mockResolvedValue({ id: 'conv-1', contactId: 'contact-1' });
        (deps.prisma as Record<string, unknown>).contact = {
            findUnique: vi.fn().mockResolvedValue(null),
        };
        (deps.prisma as Record<string, unknown>).contactBehaviorSnapshot = {
            findUnique: vi.fn().mockResolvedValue(null),
        };
        (deps.prisma as Record<string, unknown>).appointment = {
            count: vi.fn().mockResolvedValue(futureAppointments),
        };
        return { service, deps };
    }

    it('regressão 2026-09-25: "reschedule" com fluxo BOOKING e sem agendamento futuro vira booking', async () => {
        const { service, deps } = setup(0);
        await service.processMessage({
            ...baseParams,
            contentText: 'Na verdade preciso que seja a tarde...',
        });
        expect(deps.promptBuilder.buildSystemSegments).toHaveBeenCalledWith(
            expect.objectContaining({ intent: 'booking' }),
        );
        expect(deps.conversationStateRepo.upsert).toHaveBeenCalledWith(
            'conv-1',
            'tenant-1',
            expect.objectContaining({ lastIntent: 'booking', pendingFlow: 'BOOKING' }),
        );
    });

    it('com agendamento futuro, reschedule é mantido', async () => {
        const { service, deps } = setup(1);
        await service.processMessage({
            ...baseParams,
            contentText: 'Quero mudar meu horário de amanhã',
        });
        expect(deps.promptBuilder.buildSystemSegments).toHaveBeenCalledWith(
            expect.objectContaining({ intent: 'reschedule' }),
        );
    });

    it('busca agendamento futuro comparando com o relógio de Brasília, não com o instante real', async () => {
        // 18h UTC = 15h em Brasília: o instante real fica 3h à frente do relógio da agenda.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
        try {
            const { service, deps } = setup(0);
            await service.processMessage({
                ...baseParams,
                contentText: 'Na verdade preciso que seja a tarde...',
            });
            const where = (deps.prisma as { appointment: { count: ReturnType<typeof vi.fn> } })
                .appointment.count.mock.calls[0][0].where;
            expect(where.dateTime.gt).toEqual(agendaNow());
        } finally {
            vi.useRealTimers();
        }
    });
});
