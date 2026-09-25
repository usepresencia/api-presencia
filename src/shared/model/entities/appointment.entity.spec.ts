import { AppointmentEntity } from './appointment.entity';

describe('AppointmentEntity.items', () => {
    const base = {
        id: '',
        tenantId: 't1',
        contactId: 'c1',
        professionalProfileId: 'p1',
        serviceId: 's1',
        dateTime: new Date(Date.now() + 86_400_000),
    };

    it('carrega os itens informados no create', () => {
        const entity = AppointmentEntity.create({
            ...base,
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
            ],
        });
        expect(entity.items).toHaveLength(1);
        expect(entity.items[0].nameSnapshot).toBe('Coleta ou entrega');
    });

    it('usa lista vazia quando não há itens', () => {
        expect(AppointmentEntity.create(base).items).toEqual([]);
    });
});

describe('AppointmentEntity - comparação com o relógio de Brasília', () => {
    const baseWithoutDateTime = {
        id: '',
        tenantId: 't1',
        contactId: 'c1',
        professionalProfileId: 'p1',
        serviceId: 's1',
    };

    beforeEach(() => {
        // 18h UTC = 15h em Brasília.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('aceita horário do mesmo dia ainda não passado em Brasília, mesmo já tendo passado em UTC', () => {
        const entity = AppointmentEntity.create({
            ...baseWithoutDateTime,
            dateTime: new Date('2026-09-25T17:00:00.000Z'),
        });
        expect(entity.isPast()).toBe(false);
    });

    it('recusa horário já passado em Brasília', () => {
        expect(() =>
            AppointmentEntity.create({
                ...baseWithoutDateTime,
                dateTime: new Date('2026-09-25T14:00:00.000Z'),
            }),
        ).toThrow('Agendamento não pode ser no passado');
    });
});
