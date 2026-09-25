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
});
