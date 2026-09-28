import {
    addItem,
    aggregateSnapshots,
    emptyOrder,
    isSessionOrder,
    missingFields,
    orderTotal,
    refreshFromCatalog,
    removeItem,
    scheduleDurationMinutes,
    setDetails,
    slotDurationFor,
    toAppointmentItems,
    type CatalogService,
    type SessionOrder,
} from './session-order';

const COLETA: CatalogService = {
    id: 's-coleta',
    name: 'Coleta ou entrega',
    price: 10,
    durationMinutes: 15,
    occupiesSchedule: true,
    professionalProfileId: 'p1',
};
const LAVAGEM: CatalogService = {
    id: 's-lavagem',
    name: 'Lavagem de Edredom Casal',
    price: 40,
    durationMinutes: 2880,
    occupiesSchedule: false,
    professionalProfileId: 'p1',
};

function withItems(...services: CatalogService[]): SessionOrder {
    let order = emptyOrder(new Date('2026-09-25T00:00:00Z'));
    for (const s of services) {
        const result = addItem(order, s, 1);
        if ('error' in result) throw new Error(result.error);
        order = result.order;
    }
    return order;
}

describe('session-order', () => {
    it('addItem grava o snapshot e o profissional da ordem', () => {
        const order = withItems(COLETA);
        expect(order.professionalProfileId).toBe('p1');
        expect(order.items).toEqual([
            {
                serviceId: 's-coleta',
                name: 'Coleta ou entrega',
                price: 10,
                durationMinutes: 15,
                occupiesSchedule: true,
                quantity: 1,
            },
        ]);
    });

    it('addItem do mesmo serviço soma a quantidade', () => {
        const once = withItems(LAVAGEM);
        const result = addItem(once, LAVAGEM, 2);
        if ('error' in result) throw new Error(result.error);
        expect(result.order.items).toHaveLength(1);
        expect(result.order.items[0].quantity).toBe(3);
    });

    it('addItem recusa serviço de outro profissional', () => {
        const result = addItem(withItems(COLETA), { ...LAVAGEM, professionalProfileId: 'p2' }, 1);
        expect(result).toEqual({ error: expect.stringContaining('outro profissional') });
    });

    it('removeItem tira só o serviço pedido', () => {
        const order = removeItem(withItems(COLETA, LAVAGEM), 's-coleta');
        expect(order.items.map(i => i.serviceId)).toEqual(['s-lavagem']);
    });

    it('removeItem do último item libera o profissional', () => {
        expect(removeItem(withItems(COLETA), 's-coleta').professionalProfileId).toBeNull();
    });

    it('setDetails atualiza só os campos enviados', () => {
        const order = setDetails(withItems(COLETA), { address: 'Rua A, 1' });
        const next = setDetails(order, { dateTime: '2026-09-29T15:00:00.000Z' });
        expect(next.address).toBe('Rua A, 1');
        expect(next.dateTime).toBe('2026-09-29T15:00:00.000Z');
    });

    it('missingFields aponta itens e horário', () => {
        expect(missingFields(emptyOrder())).toEqual(['itens', 'horário']);
        expect(missingFields(withItems(COLETA))).toEqual(['horário']);
    });

    it('duração de agenda soma só itens que ocupam agenda, vezes a quantidade', () => {
        const result = addItem(withItems(COLETA, LAVAGEM), COLETA, 1);
        if ('error' in result) throw new Error(result.error);
        expect(scheduleDurationMinutes(result.order)).toBe(30);
    });

    it('slotDurationFor é undefined quando nenhum item ocupa agenda', () => {
        expect(slotDurationFor(withItems(LAVAGEM))).toBeUndefined();
        expect(slotDurationFor(withItems(COLETA, LAVAGEM))).toBe(15);
    });

    it('orderTotal soma preço vezes quantidade de todos os itens', () => {
        expect(orderTotal(withItems(COLETA, LAVAGEM))).toBe(50);
    });

    it('aggregateSnapshots monta os campos de compatibilidade do agendamento', () => {
        const result = addItem(withItems(COLETA, LAVAGEM), LAVAGEM, 1);
        if ('error' in result) throw new Error(result.error);
        expect(aggregateSnapshots(result.order)).toEqual({
            serviceId: 's-coleta',
            serviceNameSnapshot: 'Coleta ou entrega + 2x Lavagem de Edredom Casal',
            serviceDurationSnapshot: 15,
            servicePriceSnapshot: 10,
            totalPrice: 90,
        });
    });

    it('aggregateSnapshots usa o primeiro item quando nenhum ocupa agenda', () => {
        expect(aggregateSnapshots(withItems(LAVAGEM))).toMatchObject({
            serviceId: 's-lavagem',
            serviceDurationSnapshot: 0,
        });
    });

    it('toAppointmentItems numera as posições na ordem do pedido', () => {
        expect(toAppointmentItems(withItems(COLETA, LAVAGEM)).map(i => i.position)).toEqual([0, 1]);
    });

    it('refreshFromCatalog remove serviço inativo e atualiza preço', () => {
        const { order, changes } = refreshFromCatalog(withItems(COLETA, LAVAGEM), [
            { ...COLETA, price: 12 },
        ]);
        expect(order.items).toHaveLength(1);
        expect(order.items[0].price).toBe(12);
        expect(changes).toEqual([
            'Coleta ou entrega mudou de R$ 10,00 para R$ 12,00',
            'Lavagem de Edredom Casal não está mais disponível',
        ]);
    });

    it('refreshFromCatalog sem mudança devolve lista vazia', () => {
        expect(refreshFromCatalog(withItems(COLETA), [COLETA]).changes).toEqual([]);
    });

    it('refreshFromCatalog reporta mudança de duração', () => {
        const { order, changes } = refreshFromCatalog(withItems(COLETA), [
            { ...COLETA, durationMinutes: 30 },
        ]);
        expect(order.items[0].durationMinutes).toBe(30);
        expect(changes).toEqual(['Coleta ou entrega mudou de duração: de 15 para 30 min']);
    });

    it('refreshFromCatalog reporta quando o serviço passa a ocupar ou deixa de ocupar agenda', () => {
        const passouAOcupar = refreshFromCatalog(withItems(LAVAGEM), [
            { ...LAVAGEM, occupiesSchedule: true },
        ]);
        expect(passouAOcupar.order.items[0].occupiesSchedule).toBe(true);
        expect(passouAOcupar.changes).toEqual(['Lavagem de Edredom Casal agora ocupa agenda']);

        const deixouDeOcupar = refreshFromCatalog(withItems(COLETA), [
            { ...COLETA, occupiesSchedule: false },
        ]);
        expect(deixouDeOcupar.order.items[0].occupiesSchedule).toBe(false);
        expect(deixouDeOcupar.changes).toEqual(['Coleta ou entrega agora não ocupa agenda']);
    });

    it('refreshFromCatalog remove serviço que passou para outro profissional', () => {
        const { order, changes } = refreshFromCatalog(withItems(COLETA, LAVAGEM), [
            COLETA,
            { ...LAVAGEM, professionalProfileId: 'p2' },
        ]);
        expect(order.items.map(i => i.serviceId)).toEqual(['s-coleta']);
        expect(order.professionalProfileId).toBe('p1');
        expect(changes).toEqual([
            'Lavagem de Edredom Casal agora é atendido por outro profissional',
        ]);
    });

    it('isSessionOrder reconhece só ordens válidas', () => {
        expect(isSessionOrder(withItems(COLETA))).toBe(true);
        expect(isSessionOrder({ items: 'x' })).toBe(false);
        expect(isSessionOrder(null)).toBe(false);
    });
});
