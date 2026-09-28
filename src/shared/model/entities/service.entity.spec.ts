import { ServiceEntity } from './service.entity';

describe('ServiceEntity.occupiesSchedule', () => {
    const base = {
        id: 's1',
        tenantId: 't1',
        professionalProfileId: 'p1',
        name: 'Lavagem',
        description: null,
        durationMinutes: 2880,
        price: 40,
        imageUrl: null,
    };

    it('é true por padrão', () => {
        expect(ServiceEntity.fromPersistence(base).occupiesSchedule).toBe(true);
    });

    it('respeita o valor persistido', () => {
        expect(
            ServiceEntity.fromPersistence({ ...base, occupiesSchedule: false }).occupiesSchedule,
        ).toBe(false);
    });
});
