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
