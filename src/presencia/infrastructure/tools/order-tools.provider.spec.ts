import { OrderToolsProvider } from './order-tools.provider';
import type { SessionOrder } from '../../domain/session-order';

const SERVICES = [
    {
        id: 's-coleta',
        name: 'Coleta ou entrega',
        durationMinutes: 15,
        occupiesSchedule: true,
        professionalProfileId: 'p1',
        getPriceValue: () => 10,
    },
    {
        id: 's-lavagem',
        name: 'Lavagem de Edredom Casal',
        durationMinutes: 2880,
        occupiesSchedule: false,
        professionalProfileId: 'p1',
        getPriceValue: () => 40,
    },
    {
        id: 's-outro',
        name: 'Passadoria',
        durationMinutes: 30,
        occupiesSchedule: true,
        professionalProfileId: 'p2',
        getPriceValue: () => 20,
    },
];

function makeProvider() {
    let stored: SessionOrder | null = null;
    const stateManager = {
        getOrder: vi.fn(async () => stored),
        saveOrder: vi.fn(async (_c: string, _t: string, order: SessionOrder) => {
            stored = order;
        }),
        clearOrder: vi.fn(async () => {
            stored = null;
        }),
    };
    const provider = new OrderToolsProvider(
        { findManyByTenantId: vi.fn().mockResolvedValue(SERVICES) } as never,
        {} as never,
        {} as never,
        {} as never,
        stateManager as never,
        { emit: vi.fn() } as never,
    );
    return { provider, stateManager, current: () => stored };
}

const context = { tenantId: 't1', contactId: 'c1', conversationId: 'conv-1' };

describe('OrderToolsProvider: montar a ordem', () => {
    it('add_order_item cria a ordem e devolve a ordem completa', async () => {
        const { provider } = makeProvider();
        const result = JSON.parse(await provider.addOrderItem({ serviceId: 's-coleta' }, context));
        expect(result.success).toBe(true);
        expect(result.order.itens).toEqual([
            {
                serviceId: 's-coleta',
                nome: 'Coleta ou entrega',
                quantidade: 1,
                preco: expect.stringContaining('10,00'),
                ocupaAgenda: true,
            },
        ]);
        expect(result.order.falta).toEqual(['horário']);
    });

    it('add_order_item de dois serviços soma o total', async () => {
        const { provider } = makeProvider();
        await provider.addOrderItem({ serviceId: 's-coleta' }, context);
        const result = JSON.parse(await provider.addOrderItem({ serviceId: 's-lavagem' }, context));
        expect(result.order.total).toContain('50,00');
    });

    it('add_order_item recusa serviço inexistente sem gravar', async () => {
        const { provider, stateManager } = makeProvider();
        const result = JSON.parse(
            await provider.addOrderItem({ serviceId: 'nao-existe' }, context),
        );
        expect(result.success).toBe(false);
        expect(stateManager.saveOrder).not.toHaveBeenCalled();
    });

    it('add_order_item recusa serviço de outro profissional sem gravar', async () => {
        const { provider, stateManager } = makeProvider();
        await provider.addOrderItem({ serviceId: 's-coleta' }, context);
        const result = JSON.parse(await provider.addOrderItem({ serviceId: 's-outro' }, context));
        expect(result.success).toBe(false);
        expect(result.error).toContain('outro profissional');
        expect(stateManager.saveOrder).toHaveBeenCalledTimes(1);
    });

    it('remove_order_item tira o item', async () => {
        const { provider, current } = makeProvider();
        await provider.addOrderItem({ serviceId: 's-coleta' }, context);
        await provider.addOrderItem({ serviceId: 's-lavagem' }, context);
        await provider.removeOrderItem({ serviceId: 's-coleta' }, context);
        expect(current()?.items.map(i => i.serviceId)).toEqual(['s-lavagem']);
    });

    it('set_order_details normaliza dateTime e recusa horário no passado', async () => {
        const { provider, current } = makeProvider();
        await provider.addOrderItem({ serviceId: 's-coleta' }, context);

        await provider.setOrderDetails(
            { dateTime: '2099-09-29T15:00', address: 'Rua A, 1' },
            context,
        );
        expect(current()?.dateTime).toBe(new Date('2099-09-29T15:00').toISOString());
        expect(current()?.address).toBe('Rua A, 1');

        const past = JSON.parse(
            await provider.setOrderDetails({ dateTime: '2000-01-01T10:00:00Z' }, context),
        );
        expect(past.success).toBe(false);
    });

    it('sem conversationId devolve erro', async () => {
        const { provider } = makeProvider();
        const result = JSON.parse(
            await provider.addOrderItem({ serviceId: 's-coleta' }, { tenantId: 't1' }),
        );
        expect(result.success).toBe(false);
    });
});
