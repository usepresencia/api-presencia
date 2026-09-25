import { ToolsRegistryService } from './tools-registry.service';
import { emptyOrder } from '../../domain/session-order';

describe('ToolsRegistryService — precedência de contactId', () => {
    let basicsTools: {
        listAppointments: ReturnType<typeof vi.fn>;
        getNextAppointment: ReturnType<typeof vi.fn>;
    };
    let advancedTools: { getContactAppointmentHistory: ReturnType<typeof vi.fn> };
    let llmSecurityMetrics: { recordToolCall: ReturnType<typeof vi.fn> };
    let errorConverter: {
        categorizeError: ReturnType<typeof vi.fn>;
        toUserMessage: ReturnType<typeof vi.fn>;
    };
    let registry: ToolsRegistryService;

    beforeEach(() => {
        basicsTools = {
            listAppointments: vi.fn().mockResolvedValue('[]'),
            getNextAppointment: vi.fn().mockResolvedValue('{}'),
        };
        advancedTools = { getContactAppointmentHistory: vi.fn().mockResolvedValue([]) };
        llmSecurityMetrics = { recordToolCall: vi.fn() };
        errorConverter = { categorizeError: vi.fn(), toUserMessage: vi.fn() };

        registry = new ToolsRegistryService(
            basicsTools as never,
            advancedTools as never,
            {} as never, // prisma
            llmSecurityMetrics as never,
            errorConverter as never,
            { getOrder: vi.fn().mockResolvedValue(null) } as never,
            {} as never,
        );
    });

    /**
     * Regressão: `args.contactId` vem de texto gerado pelo LLM (não confiável —
     * um cuid é fácil de sair trocado/errado na saída do modelo).
     * `context.contactId` é o contato real da conversa, resolvido pelo canal
     * autenticado (WhatsApp/app) antes da IA sequer rodar. Sempre que os dois
     * existirem, o contexto tem que vencer.
     */
    it('list_appointments: usa context.contactId em vez de args.contactId', async () => {
        await registry.execute(
            { id: 't1', name: 'list_appointments', arguments: { contactId: 'contact_da_ia' } },
            { tenantId: 'tenant_1', contactId: 'contact_real' },
        );

        expect(basicsTools.listAppointments).toHaveBeenCalledWith('tenant_1', 'contact_real');
    });

    it('list_appointments: cai para args.contactId quando o context não tem contactId', async () => {
        await registry.execute(
            { id: 't1', name: 'list_appointments', arguments: { contactId: 'contact_da_ia' } },
            { tenantId: 'tenant_1' },
        );

        expect(basicsTools.listAppointments).toHaveBeenCalledWith('tenant_1', 'contact_da_ia');
    });

    /**
     * Reprodução do incidente real: cliente pede para verificar agendamento e
     * a IA escala em vez de responder. A IA (corretamente, já que não deve
     * inventar um ID interno que nunca recebeu) chama `list_appointments` sem
     * `contactId` nos args — só com `tenantId`. O schema Zod exigia
     * `contactId` como argumento da própria IA e rejeitava a chamada com
     * "contactId Required" antes mesmo do fallback pro `context.contactId`
     * rodar. Esse teste falha até o fix em `execute()` mesclar
     * `context.contactId` no objeto validado, igual já era feito com `tenantId`.
     */
    it('list_appointments: não falha quando a IA omite contactId e o context tem contactId', async () => {
        const result = await registry.execute(
            { id: 't1', name: 'list_appointments', arguments: {} },
            { tenantId: 'tenant_1', contactId: 'contact_real' },
        );

        expect(result.isError).toBeFalsy();
        expect(basicsTools.listAppointments).toHaveBeenCalledWith('tenant_1', 'contact_real');
    });

    it('get_next_appointment: não falha quando a IA omite contactId e o context tem contactId', async () => {
        const result = await registry.execute(
            { id: 't1', name: 'get_next_appointment', arguments: {} },
            { tenantId: 'tenant_1', contactId: 'contact_real' },
        );

        expect(result.isError).toBeFalsy();
        expect(basicsTools.getNextAppointment).toHaveBeenCalledWith('contact_real');
    });

    it('get_next_appointment: usa context.contactId em vez de args.contactId', async () => {
        await registry.execute(
            { id: 't1', name: 'get_next_appointment', arguments: { contactId: 'contact_da_ia' } },
            { tenantId: 'tenant_1', contactId: 'contact_real' },
        );

        expect(basicsTools.getNextAppointment).toHaveBeenCalledWith('contact_real');
    });

    it('get_contact_appointment_history: usa context.contactId em vez de args.contactId', async () => {
        await registry.execute(
            {
                id: 't1',
                name: 'get_contact_appointment_history',
                arguments: { contactId: 'contact_da_ia' },
            },
            { tenantId: 'tenant_1', contactId: 'contact_real' },
        );

        expect(advancedTools.getContactAppointmentHistory).toHaveBeenCalledWith('contact_real');
    });
});

describe('ToolsRegistryService: get_available_slots com ordem', () => {
    function makeRegistry(order: unknown) {
        const basicsTools = { getAvailableSlots: vi.fn().mockResolvedValue('{}') };
        const stateManager = { getOrder: vi.fn().mockResolvedValue(order) };
        const registry = new ToolsRegistryService(
            basicsTools as never,
            {} as never,
            {} as never,
            { recordToolCall: vi.fn() } as never,
            {} as never,
            stateManager as never,
            {} as never,
        );
        return { registry, basicsTools };
    }

    const call = (args: Record<string, unknown>) => ({
        id: 'c1',
        name: 'get_available_slots',
        arguments: { professionalProfileId: 'p1', date: '2026-09-29', ...args },
    });
    const context = { tenantId: 't1', contactId: 'c1', conversationId: 'conv-1' };
    const order = {
        ...emptyOrder(),
        professionalProfileId: 'p1',
        items: [
            {
                serviceId: 's1',
                name: 'Coleta',
                price: 10,
                durationMinutes: 15,
                occupiesSchedule: true,
                quantity: 1,
            },
            {
                serviceId: 's2',
                name: 'Lavagem',
                price: 40,
                durationMinutes: 2880,
                occupiesSchedule: false,
                quantity: 1,
            },
        ],
    };

    it('sem serviceId e com ordem, usa a duração somada dos itens que ocupam agenda', async () => {
        const { registry, basicsTools } = makeRegistry(order);
        await registry.execute(call({}), context);
        expect(basicsTools.getAvailableSlots).toHaveBeenCalledWith(
            't1',
            'p1',
            '2026-09-29',
            undefined,
            15,
        );
    });

    it('com ordem, ignora o serviceId e usa a duração da ordem', async () => {
        const { registry, basicsTools } = makeRegistry(order);
        await registry.execute(call({ serviceId: 's2' }), context);
        expect(basicsTools.getAvailableSlots).toHaveBeenCalledWith(
            't1',
            'p1',
            '2026-09-29',
            undefined,
            15,
        );
    });

    it('sem ordem, mantém o serviceId', async () => {
        const { registry, basicsTools } = makeRegistry(null);
        await registry.execute(call({ serviceId: 's1' }), context);
        expect(basicsTools.getAvailableSlots).toHaveBeenCalledWith(
            't1',
            'p1',
            '2026-09-29',
            's1',
            undefined,
        );
    });

    it('com ordem vazia, mantém o serviceId', async () => {
        const { registry, basicsTools } = makeRegistry(emptyOrder());
        await registry.execute(call({ serviceId: 's1' }), context);
        expect(basicsTools.getAvailableSlots).toHaveBeenCalledWith(
            't1',
            'p1',
            '2026-09-29',
            's1',
            undefined,
        );
    });

    it('sem ordem, não passa duração', async () => {
        const { registry, basicsTools } = makeRegistry(null);
        await registry.execute(call({}), context);
        expect(basicsTools.getAvailableSlots).toHaveBeenCalledWith(
            't1',
            'p1',
            '2026-09-29',
            undefined,
            undefined,
        );
    });
});
