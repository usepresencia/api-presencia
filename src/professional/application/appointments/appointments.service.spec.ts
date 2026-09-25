import { BadRequestException } from '@nestjs/common';
import { ProfessionalAppointmentsService } from './appointments.service';

describe('ProfessionalAppointmentsService.create - comparação com o relógio de Brasília', () => {
    const tenantId = 't1';
    const professionalProfileId = 'p1';

    const buildService = () => {
        const contactsService = { findById: vi.fn().mockResolvedValue({ id: 'c1' }) };
        const serviceRepo = {
            findByIdAndProfessionalId: vi.fn().mockResolvedValue({
                durationMinutes: 30,
                getPriceValue: () => 100,
            }),
        };
        const appointmentRepo = {
            findManyByProfessionalProfileId: vi.fn().mockResolvedValue([]),
            save: vi.fn().mockResolvedValue('apt-1'),
        };
        const availabilitySlotsService = {};
        const prisma = {};
        const appointmentNotifications = {};
        const domainEvents = { emit: vi.fn() };

        const service = new ProfessionalAppointmentsService(
            appointmentRepo as never,
            serviceRepo as never,
            availabilitySlotsService as never,
            contactsService as never,
            prisma as never,
            appointmentNotifications as never,
            domainEvents as never,
        );

        return { service, appointmentRepo };
    };

    beforeEach(() => {
        // 18h UTC = 15h em Brasília.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('aceita horário do mesmo dia ainda não passado em Brasília, mesmo já tendo passado em UTC', async () => {
        const { service } = buildService();

        await expect(
            service.create(tenantId, professionalProfileId, {
                contactId: 'c1',
                serviceId: 's1',
                dateTime: '2026-09-25T17:00:00.000Z',
            } as never),
        ).resolves.toEqual({ id: 'apt-1' });
    });

    it('recusa horário já passado em Brasília', async () => {
        const { service } = buildService();

        await expect(
            service.create(tenantId, professionalProfileId, {
                contactId: 'c1',
                serviceId: 's1',
                dateTime: '2026-09-25T14:00:00.000Z',
            } as never),
        ).rejects.toThrow(BadRequestException);
    });

    it('busca o mesmo dia por limites de dia em UTC explícito, independente do TZ do processo', async () => {
        const originalTz = process.env.TZ;
        process.env.TZ = 'America/Sao_Paulo';
        try {
            const { service, appointmentRepo } = buildService();

            await service.create(tenantId, professionalProfileId, {
                contactId: 'c1',
                serviceId: 's1',
                dateTime: '2026-09-25T20:00:00.000Z',
            } as never);

            const [, , filters] = appointmentRepo.findManyByProfessionalProfileId.mock.calls[0];
            expect(filters.dateFrom.toISOString()).toBe('2026-09-25T00:00:00.000Z');
            expect(filters.dateTo.toISOString()).toBe('2026-09-25T23:59:59.999Z');
        } finally {
            if (originalTz === undefined) {
                delete process.env.TZ;
            } else {
                process.env.TZ = originalTz;
            }
        }
    });
});

describe('ProfessionalAppointmentsService: painel usa o relógio de Brasília para "hoje" e períodos', () => {
    const tenantId = 't1';
    const professionalProfileId = 'p1';

    const buildEntity = (overrides: Record<string, unknown>) => ({
        id: 'apt-x',
        tenantId,
        professionalProfileId,
        contactId: 'c1',
        serviceId: null,
        notes: null,
        addressSnapshot: null,
        cancellationReason: null,
        totalPrice: null,
        servicePriceSnapshot: null,
        serviceDurationSnapshot: null,
        status: 'confirmed',
        ...overrides,
    });

    const buildService = (appointments: Record<string, unknown>[] = []) => {
        const appointmentRepo = {
            findManyByProfessionalProfileId: vi.fn().mockResolvedValue(appointments),
            getCountsByProfessionalProfileId: vi
                .fn()
                .mockResolvedValue({ pending: 0, confirmed: 0, finalized: 0, cancelled: 0 }),
        };
        const serviceRepo = { findById: vi.fn().mockResolvedValue(null) };
        const availabilitySlotsService = { getTotalHoursInRange: vi.fn().mockResolvedValue(0) };
        const contactsService = {};
        const prisma = { contact: { findMany: vi.fn().mockResolvedValue([]) } };
        const appointmentNotifications = {};
        const domainEvents = { emit: vi.fn() };

        const service = new ProfessionalAppointmentsService(
            appointmentRepo as never,
            serviceRepo as never,
            availabilitySlotsService as never,
            contactsService as never,
            prisma as never,
            appointmentNotifications as never,
            domainEvents as never,
        );

        return { service, appointmentRepo };
    };

    beforeEach(() => {
        // 22h30 de 25/09 em Brasília, mas já 26/09 em UTC.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-26T01:30:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('getUpcomingAppointments busca a partir do início do dia em Brasília, não da meia-noite UTC do servidor', async () => {
        const { service, appointmentRepo } = buildService([]);

        await service.getUpcomingAppointments(tenantId, professionalProfileId);

        const [, , filters] = appointmentRepo.findManyByProfessionalProfileId.mock.calls[0];
        expect(filters.dateFrom.toISOString()).toBe('2026-09-25T00:00:00.000Z');
    });

    it('getUpcomingAppointments considera "agora" no relógio de Brasília para decidir o que já passou', async () => {
        const aindaNaoChegou = buildEntity({
            id: 'a-futuro',
            dateTime: new Date('2026-09-25T23:00:00.000Z'), // 20h em Brasília, ainda não chegou
        });
        const jaPassou = buildEntity({
            id: 'a-passado',
            dateTime: new Date('2026-09-25T20:00:00.000Z'), // 17h em Brasília, já passou
        });
        const { service } = buildService([aindaNaoChegou, jaPassou]);

        const result = await service.getUpcomingAppointments(tenantId, professionalProfileId);

        expect(result.map(a => a.id)).toEqual(['a-futuro']);
    });

    it('getRecentAppointments busca a partir de 30 dias antes do início do dia em Brasília', async () => {
        const { service, appointmentRepo } = buildService([]);

        await service.getRecentAppointments(tenantId, professionalProfileId);

        const [, , filters] = appointmentRepo.findManyByProfessionalProfileId.mock.calls[0];
        expect(filters.dateFrom.toISOString()).toBe('2026-08-26T00:00:00.000Z');
        expect(filters.dateTo.toISOString()).toBe('2026-09-25T22:30:00.000Z');
    });

    it('getRecentAppointments não trata um horário ainda futuro em Brasília como já ocorrido', async () => {
        const aindaNaoChegou = buildEntity({
            id: 'a-futuro',
            dateTime: new Date('2026-09-25T23:00:00.000Z'), // 20h em Brasília, ainda não chegou
        });
        const { service } = buildService([aindaNaoChegou]);

        const result = await service.getRecentAppointments(tenantId, professionalProfileId);

        expect(result).toEqual([]);
    });

    it('getMyAppointmentStats usa o relógio de Brasília para separar próximos de já ocorridos', async () => {
        const aindaNaoChegou = buildEntity({
            id: 'a-futuro',
            dateTime: new Date('2026-09-25T23:00:00.000Z'), // 20h em Brasília, ainda não chegou
        });
        const jaPassou = buildEntity({
            id: 'a-passado',
            dateTime: new Date('2026-09-25T20:00:00.000Z'), // 17h em Brasília, já passou
        });
        const { service } = buildService([aindaNaoChegou, jaPassou]);

        const stats = await service.getMyAppointmentStats(
            tenantId,
            professionalProfileId,
            new Date('2026-09-01T00:00:00.000Z'),
            new Date('2026-09-30T23:59:59.999Z'),
        );

        expect(stats.upcomingAppointments?.map(a => a.id)).toEqual(['a-futuro']);
    });
});
