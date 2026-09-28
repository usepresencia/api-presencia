import {
    BasicsToolsProvider,
    formatAgendaDateTime,
    formatAppointmentSummary,
} from './basics-tools.provider';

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
            {
                findMany: vi
                    .fn()
                    .mockResolvedValue([
                        { id: 'prof_1', tenantId: 'tenant_1', displayName: 'Prof' },
                    ]),
            } as never, // professionalRepo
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

    describe('comparação com o relógio de Brasília', () => {
        beforeEach(() => {
            // 18h UTC = 15h em Brasília.
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('aceita horário do mesmo dia ainda não passado em Brasília, mesmo já tendo passado em UTC', async () => {
            const result = await provider.createAppointment(
                'tenant_1',
                {
                    contactId: 'contact_1',
                    professionalProfileId: 'prof_1',
                    dateTime: '2026-09-25T17:00:00.000Z',
                },
                { tenantId: 'tenant_1' },
            );

            expect(JSON.parse(result)).not.toHaveProperty('error');
            expect(appointmentRepo.save).toHaveBeenCalled();
        });

        it('recusa horário já passado em Brasília', async () => {
            const result = await provider.createAppointment(
                'tenant_1',
                {
                    contactId: 'contact_1',
                    professionalProfileId: 'prof_1',
                    dateTime: '2026-09-25T14:00:00.000Z',
                },
                { tenantId: 'tenant_1' },
            );

            expect(JSON.parse(result)).toEqual(
                expect.objectContaining({ error: expect.stringContaining('passado') }),
            );
            expect(appointmentRepo.save).not.toHaveBeenCalled();
        });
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

describe('BasicsToolsProvider: validação do professionalProfileId', () => {
    const PROF = {
        id: 'cmu5htgso000h01pop9h0ga54',
        tenantId: 'tenant_1',
        displayName: 'Coleta',
        isHomeService: true,
        isInPerson: false,
    };
    const PROF_2 = {
        id: 'prof_2',
        tenantId: 'tenant_1',
        displayName: 'Entrega',
        isHomeService: true,
        isInPerson: false,
    };

    function makeProvider(professionals: unknown[]) {
        const professionalRepo = {
            findMany: vi.fn().mockResolvedValue(professionals),
            findById: vi.fn(
                async (id: string) =>
                    (professionals as { id: string }[]).find(p => p.id === id) ?? null,
            ),
        };
        const availabilitySlotsService = {
            getAvailableSlots: vi
                .fn()
                .mockResolvedValue({ standardStarts: ['2026-09-28T17:00:00.000Z'] }),
        };
        const appointmentRepo = { save: vi.fn().mockResolvedValue('appt_1') };
        const provider = new BasicsToolsProvider(
            appointmentRepo as never,
            { findByIdAndProfessionalId: vi.fn() } as never,
            {} as never,
            professionalRepo as never,
            availabilitySlotsService as never,
            {} as never,
            {} as never,
            {} as never,
            { emit: vi.fn() } as never,
        );
        return { provider, professionalRepo, availabilitySlotsService, appointmentRepo };
    }

    it('regressão 2026-09-25: id inventado com um único profissional usa o profissional do tenant', async () => {
        const { provider, availabilitySlotsService } = makeProvider([PROF]);
        await provider.getAvailableSlots('tenant_1', 'prof-coleta-entrega', '2026-09-28');
        expect(availabilitySlotsService.getAvailableSlots).toHaveBeenCalledWith(
            'tenant_1',
            PROF.id,
            '2026-09-28',
            undefined,
        );
    });

    it('id inventado com vários profissionais devolve erro com os ids válidos, nunca lista vazia', async () => {
        const { provider, availabilitySlotsService } = makeProvider([PROF, PROF_2]);
        const result = JSON.parse(
            await provider.getAvailableSlots('tenant_1', 'UNKNOWN', '2026-09-28'),
        );
        expect(result.error).toContain('professionalProfileId desconhecido');
        expect(result.validProfessionals).toEqual([
            { professionalProfileId: PROF.id, name: 'Coleta' },
            { professionalProfileId: 'prof_2', name: 'Entrega' },
        ]);
        expect(availabilitySlotsService.getAvailableSlots).not.toHaveBeenCalled();
    });

    it('id válido segue direto', async () => {
        const { provider, availabilitySlotsService } = makeProvider([PROF, PROF_2]);
        await provider.getAvailableSlots('tenant_1', 'prof_2', '2026-09-28');
        expect(availabilitySlotsService.getAvailableSlots).toHaveBeenCalledWith(
            'tenant_1',
            'prof_2',
            '2026-09-28',
            undefined,
        );
    });

    it('get_professional_profile resolve id inventado com um único profissional', async () => {
        const { provider } = makeProvider([PROF]);
        const result = JSON.parse(await provider.getProfessionalProfile('tenant_1', 'UNKNOWN'));
        expect(result.id).toBe(PROF.id);
    });

    it('create_appointment resolve id inventado com um único profissional', async () => {
        const { provider, appointmentRepo } = makeProvider([PROF]);
        await provider.createAppointment(
            'tenant_1',
            {
                professionalProfileId: 'UNKNOWN',
                dateTime: new Date(Date.now() + 86_400_000).toISOString(),
            },
            { tenantId: 'tenant_1', contactId: 'contact_1' },
        );
        expect(appointmentRepo.save).toHaveBeenCalledWith(
            expect.objectContaining({ professionalProfileId: PROF.id }),
        );
    });

    it('create_appointment com id inventado e vários profissionais não grava', async () => {
        const { provider, appointmentRepo } = makeProvider([PROF, PROF_2]);
        const result = JSON.parse(
            await provider.createAppointment(
                'tenant_1',
                {
                    professionalProfileId: 'UNKNOWN',
                    dateTime: new Date(Date.now() + 86_400_000).toISOString(),
                },
                { tenantId: 'tenant_1', contactId: 'contact_1' },
            ),
        );
        expect(result.error).toContain('professionalProfileId desconhecido');
        expect(appointmentRepo.save).not.toHaveBeenCalled();
    });
});

describe('BasicsToolsProvider.createAppointment: resumo do que foi agendado', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-01T12:00:00.000Z'));
    });
    afterEach(() => vi.useRealTimers());

    it('devolve dia da semana e horário gravado (relógio do negócio em UTC), para a IA confirmar com respaldo', async () => {
        const provider = new BasicsToolsProvider(
            { save: vi.fn().mockResolvedValue('appt_1') } as never,
            { findByIdAndProfessionalId: vi.fn() } as never,
            {} as never,
            {
                findMany: vi
                    .fn()
                    .mockResolvedValue([
                        { id: 'prof_1', tenantId: 'tenant_1', displayName: 'Prof' },
                    ]),
            } as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            { emit: vi.fn() } as never,
        );
        const result = JSON.parse(
            await provider.createAppointment(
                'tenant_1',
                { professionalProfileId: 'prof_1', dateTime: '2026-09-29T15:00:00.000Z' },
                { tenantId: 'tenant_1', contactId: 'contact_1' },
            ),
        );
        expect(result).toMatchObject({ id: 'appt_1', success: true });
        expect(result.resumo).toBe('Agendado para terça às 15h (29/09/2026)');
    });

    it('horário quebrado mantém os minutos', async () => {
        const provider = new BasicsToolsProvider(
            { save: vi.fn().mockResolvedValue('appt_2') } as never,
            { findByIdAndProfessionalId: vi.fn() } as never,
            {} as never,
            {
                findMany: vi
                    .fn()
                    .mockResolvedValue([
                        { id: 'prof_1', tenantId: 'tenant_1', displayName: 'Prof' },
                    ]),
            } as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            { emit: vi.fn() } as never,
        );
        const result = JSON.parse(
            await provider.createAppointment(
                'tenant_1',
                { professionalProfileId: 'prof_1', dateTime: '2026-09-28T09:30:00.000Z' },
                { tenantId: 'tenant_1', contactId: 'contact_1' },
            ),
        );
        expect(result.resumo).toBe('Agendado para segunda às 9h30 (28/09/2026)');
    });
});

describe('formatAppointmentSummary: horário gravado é o relógio do negócio', () => {
    it('15:00Z vira 15h, sem converter fuso', () => {
        expect(formatAppointmentSummary(new Date('2026-09-29T15:00:00.000Z'))).toBe(
            'Agendado para terça às 15h (29/09/2026)',
        );
    });

    it('fim do dia não vira o dia seguinte nem o anterior', () => {
        expect(formatAppointmentSummary(new Date('2026-09-29T23:30:00.000Z'))).toBe(
            'Agendado para terça às 23h30 (29/09/2026)',
        );
        expect(formatAppointmentSummary(new Date('2026-09-29T01:00:00.000Z'))).toBe(
            'Agendado para terça às 1h (29/09/2026)',
        );
    });
});

describe('formatAgendaDateTime: horário curto para o prompt', () => {
    it('15:00Z vira "terça 29/09 às 15h"', () => {
        expect(formatAgendaDateTime('2026-09-29T15:00:00.000Z')).toBe('terça 29/09 às 15h');
    });

    it('mantém os minutos', () => {
        expect(formatAgendaDateTime(new Date('2026-09-28T09:30:00.000Z'))).toBe(
            'segunda 28/09 às 9h30',
        );
    });
});

describe('BasicsToolsProvider.rescheduleAppointment: comparação com o relógio de Brasília', () => {
    let appointmentRepo: {
        findById: ReturnType<typeof vi.fn>;
        updateDateTime: ReturnType<typeof vi.fn>;
    };
    let provider: BasicsToolsProvider;

    beforeEach(() => {
        appointmentRepo = {
            findById: vi.fn().mockResolvedValue({
                status: 'pending',
                dateTime: new Date('2026-09-20T15:00:00.000Z'),
            }),
            updateDateTime: vi.fn().mockResolvedValue(undefined),
        };

        provider = new BasicsToolsProvider(
            appointmentRepo as never,
            {} as never, // serviceRepo
            {} as never, // reviewRepo
            {} as never, // professionalRepo
            {} as never, // availabilitySlotsService
            {} as never, // listAppointmentsPort
            {} as never, // prisma
            {} as never, // appointmentNotifications
            { emit: vi.fn() } as never, // domainEventEmitter
        );

        // 18h UTC = 15h em Brasília.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('aceita horário do mesmo dia ainda não passado em Brasília, mesmo já tendo passado em UTC', async () => {
        const result = await provider.rescheduleAppointment(
            { appointmentId: 'apt_1', dateTime: '2026-09-25T17:00:00.000Z' },
            { tenantId: 'tenant_1', contactId: 'contact_1' },
        );

        expect(JSON.parse(result)).toEqual(expect.objectContaining({ success: true }));
        expect(appointmentRepo.updateDateTime).toHaveBeenCalled();
    });

    it('recusa horário já passado em Brasília', async () => {
        const result = await provider.rescheduleAppointment(
            { appointmentId: 'apt_1', dateTime: '2026-09-25T14:00:00.000Z' },
            { tenantId: 'tenant_1', contactId: 'contact_1' },
        );

        expect(JSON.parse(result)).toEqual(
            expect.objectContaining({ error: expect.stringContaining('future') }),
        );
        expect(appointmentRepo.updateDateTime).not.toHaveBeenCalled();
    });
});
