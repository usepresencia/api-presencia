import { AppointmentPrismaRepository } from './appointment.prisma.repository';
import { AppointmentEntity } from '@/shared/model/entities/appointment.entity';
import { agendaNow } from '@/shared/utils/agenda-clock';

describe('AppointmentPrismaRepository.save', () => {
    const dateTime = new Date(Date.now() + 86_400_000);

    function makeRepo() {
        const create = vi.fn().mockResolvedValue({ id: 'appt_1' });
        const repo = new AppointmentPrismaRepository({ appointment: { create } } as never);
        return { repo, create };
    }

    it('grava os itens no mesmo create do agendamento', async () => {
        const { repo, create } = makeRepo();
        const entity = AppointmentEntity.create({
            id: '',
            tenantId: 't1',
            contactId: 'c1',
            professionalProfileId: 'p1',
            serviceId: 's1',
            dateTime,
            items: [
                {
                    serviceId: 's1',
                    nameSnapshot: 'Coleta ou entrega',
                    priceSnapshot: 10,
                    durationSnapshot: 15,
                    occupiesSchedule: true,
                    quantity: 1,
                    position: 0,
                },
                {
                    serviceId: 's2',
                    nameSnapshot: 'Lavagem de Edredom Casal',
                    priceSnapshot: 40,
                    durationSnapshot: 2880,
                    occupiesSchedule: false,
                    quantity: 1,
                    position: 1,
                },
            ],
        });

        await expect(repo.save(entity)).resolves.toBe('appt_1');

        const data = create.mock.calls[0][0].data;
        expect(data.items.create).toHaveLength(2);
        expect(data.items.create[1]).toEqual({
            serviceId: 's2',
            nameSnapshot: 'Lavagem de Edredom Casal',
            priceSnapshot: 40,
            durationSnapshot: 2880,
            occupiesSchedule: false,
            quantity: 1,
            position: 1,
        });
    });

    it('não envia items quando o agendamento não tem itens', async () => {
        const { repo, create } = makeRepo();
        await repo.save(
            AppointmentEntity.create({
                id: '',
                tenantId: 't1',
                contactId: 'c1',
                professionalProfileId: 'p1',
                serviceId: 's1',
                dateTime,
            }),
        );
        expect(create.mock.calls[0][0].data).not.toHaveProperty('items');
    });
});

describe('AppointmentPrismaRepository: consultas de agendamento futuro usam o relógio de Brasília', () => {
    beforeEach(() => {
        // 18h UTC = 15h em Brasília: o instante real fica 3h à frente do relógio da agenda.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('findNextByContactId filtra por agendaNow, não pelo instante real', async () => {
        const findFirst = vi.fn().mockResolvedValue(null);
        const repo = new AppointmentPrismaRepository({ appointment: { findFirst } } as never);

        await repo.findNextByContactId('c1');

        const where = findFirst.mock.calls[0][0].where;
        expect(where.dateTime.gte).toEqual(agendaNow());
    });

    it('findNextByProfessionalProfileId filtra por agendaNow, não pelo instante real', async () => {
        const findFirst = vi.fn().mockResolvedValue(null);
        const repo = new AppointmentPrismaRepository({ appointment: { findFirst } } as never);

        await repo.findNextByProfessionalProfileId('t1', 'p1');

        const where = findFirst.mock.calls[0][0].where;
        expect(where.dateTime.gte).toEqual(agendaNow());
    });
});
