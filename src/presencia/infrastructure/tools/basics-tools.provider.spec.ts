import { BasicsToolsProvider } from './basics-tools.provider';

describe('BasicsToolsProvider.createAppointment', () => {
    let appointmentRepo: { save: ReturnType<typeof vi.fn> };
    let serviceRepo: { findByIdAndProfessionalId: ReturnType<typeof vi.fn> };
    let domainEventEmitter: { emit: ReturnType<typeof vi.fn> };
    let provider: BasicsToolsProvider;

    beforeEach(() => {
        appointmentRepo = { save: vi.fn().mockResolvedValue('appt_1') };
        serviceRepo = { findByIdAndProfessionalId: vi.fn() };
        domainEventEmitter = { emit: vi.fn() };

        provider = new BasicsToolsProvider(
            appointmentRepo as never,
            serviceRepo as never,
            {} as never, // reviewRepo
            {} as never, // professionalRepo
            {} as never, // availabilitySlotsService
            {} as never, // listAppointmentsPort
            {} as never, // prisma
            {} as never, // appointmentNotifications
            domainEventEmitter as never,
        );
    });

    const futureDateTime = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    /**
     * Regressão: um FK violation em produção (Appointment_contactId_fkey) veio
     * da IA citando um contactId errado nos args da tool — o contato real da
     * conversa (context.contactId) é confiável (vem do canal autenticado), o
     * args.contactId não é (é texto gerado pelo LLM). context.contactId tem
     * que vencer sempre que existir.
     */
    it('usa context.contactId em vez de args.contactId quando ambos existem', async () => {
        await provider.createAppointment(
            'tenant_1',
            {
                contactId: 'contact_ERRADO_vindo_da_ia',
                professionalProfileId: 'prof_1',
                dateTime: futureDateTime,
            },
            { tenantId: 'tenant_1', contactId: 'contact_REAL_da_conversa' },
        );

        expect(appointmentRepo.save).toHaveBeenCalledWith(
            expect.objectContaining({ contactId: 'contact_REAL_da_conversa' }),
        );
    });

    it('cai para args.contactId quando o context não tem contactId (ex.: chamada sem conversa associada)', async () => {
        await provider.createAppointment(
            'tenant_1',
            {
                contactId: 'contact_dos_args',
                professionalProfileId: 'prof_1',
                dateTime: futureDateTime,
            },
            { tenantId: 'tenant_1' },
        );

        expect(appointmentRepo.save).toHaveBeenCalledWith(
            expect.objectContaining({ contactId: 'contact_dos_args' }),
        );
    });

    it('retorna erro de validação quando nem context nem args têm contactId', async () => {
        const result = await provider.createAppointment(
            'tenant_1',
            { professionalProfileId: 'prof_1', dateTime: futureDateTime },
            { tenantId: 'tenant_1' },
        );

        expect(JSON.parse(result)).toEqual(
            expect.objectContaining({ error: expect.stringContaining('contactId') }),
        );
        expect(appointmentRepo.save).not.toHaveBeenCalled();
    });
});

describe('BasicsToolsProvider.listServices', () => {
    let serviceRepo: { findManyByTenantId: ReturnType<typeof vi.fn> };
    let provider: BasicsToolsProvider;

    beforeEach(() => {
        serviceRepo = { findManyByTenantId: vi.fn() };

        provider = new BasicsToolsProvider(
            {} as never, // appointmentRepo
            serviceRepo as never,
            {} as never, // reviewRepo
            {} as never, // professionalRepo
            {} as never, // availabilitySlotsService
            {} as never, // listAppointmentsPort
            {} as never, // prisma
            {} as never, // appointmentNotifications
            {} as never, // domainEventEmitter
        );
    });

    /**
     * Regressão: a IA respondia "R$ 50" (sem casas decimais) porque o tool
     * result serializava `price` como número puro (JSON.stringify(50) ===
     * "50", sem ",00") — a IA só reproduzia o que via no JSON. Formatando o
     * preço como string BRL já no tool result, a IA não precisa "adivinhar"
     * a formatação, só repetir o que já vem pronto.
     */
    it('formata price como string BRL com 2 casas decimais, mesmo para valor redondo', async () => {
        serviceRepo.findManyByTenantId.mockResolvedValue([
            {
                id: 'svc_1',
                name: 'Corte de cabelo',
                description: null,
                durationMinutes: 30,
                professionalProfileId: 'prof_1',
                getPriceValue: () => 50,
            },
        ]);

        const result = await provider.listServices('tenant_1');

        expect(JSON.parse(result)).toEqual([expect.objectContaining({ price: 'R$ 50,00' })]);
    });

    it('formata price quebrado corretamente', async () => {
        serviceRepo.findManyByTenantId.mockResolvedValue([
            {
                id: 'svc_1',
                name: 'Pacote',
                description: null,
                durationMinutes: 60,
                professionalProfileId: 'prof_1',
                getPriceValue: () => 1234.5,
            },
        ]);

        const result = await provider.listServices('tenant_1');

        expect(JSON.parse(result)).toEqual([expect.objectContaining({ price: 'R$ 1.234,50' })]);
    });
});
