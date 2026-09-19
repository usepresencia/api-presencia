import { ToolsRegistryService } from './tools-registry.service';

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
