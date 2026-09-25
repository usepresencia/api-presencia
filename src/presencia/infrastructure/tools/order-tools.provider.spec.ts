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

function makeProvider(opts: { freeStarts?: string[]; services?: typeof SERVICES } = {}) {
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
    const serviceRepo = {
        findManyByTenantId: vi.fn().mockResolvedValue(opts.services ?? SERVICES),
    };
    const appointmentRepo = { save: vi.fn().mockResolvedValue('appt_1') };
    const availability = {
        getAvailableSlots: vi.fn().mockResolvedValue({
            standardStarts: [],
            quickFitStarts: opts.freeStarts ?? ['2099-09-29T15:00:00.000Z'],
        }),
    };
    const emitter = { emit: vi.fn() };
    const provider = new OrderToolsProvider(
        serviceRepo as never,
        {
            findById: vi.fn().mockResolvedValue({ displayName: 'Lavanderia Sol' }),
            findMany: vi.fn().mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]),
        } as never,
        appointmentRepo as never,
        availability as never,
        stateManager as never,
        emitter as never,
    );
    return {
        provider,
        stateManager,
        serviceRepo,
        appointmentRepo,
        availability,
        emitter,
        current: () => stored,
    };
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

        // Sem offset é relógio do negócio gravado como UTC, independente do fuso da máquina.
        const originalTz = process.env.TZ;
        process.env.TZ = 'America/Sao_Paulo';
        try {
            await provider.setOrderDetails(
                { dateTime: '2099-09-29T15:00', address: 'Rua A, 1' },
                context,
            );
        } finally {
            process.env.TZ = originalTz;
        }
        expect(current()?.dateTime).toBe('2099-09-29T15:00:00.000Z');
        expect(current()?.address).toBe('Rua A, 1');

        const past = JSON.parse(
            await provider.setOrderDetails({ dateTime: '2000-01-01T10:00:00Z' }, context),
        );
        expect(past.success).toBe(false);
    });

    it('set_order_details aceita horário do mesmo dia ainda não passado em Brasília, mesmo já tendo passado em UTC', async () => {
        const { provider, current } = makeProvider();
        // 18h UTC = 15h em Brasília.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
        try {
            const result = JSON.parse(
                await provider.setOrderDetails({ dateTime: '2026-09-25T17:00:00.000Z' }, context),
            );
            expect(result.success).toBe(true);
            expect(current()?.dateTime).toBe('2026-09-25T17:00:00.000Z');
        } finally {
            vi.useRealTimers();
        }
    });

    it('set_order_details recusa horário já passado em Brasília', async () => {
        const { provider } = makeProvider();
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
        try {
            const result = JSON.parse(
                await provider.setOrderDetails({ dateTime: '2026-09-25T14:00:00.000Z' }, context),
            );
            expect(result.success).toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });

    it('set_order_details aceita dateTime com Z', async () => {
        const { provider, current } = makeProvider();
        await provider.setOrderDetails({ dateTime: '2099-09-29T15:00:00.000Z' }, context);
        expect(current()?.dateTime).toBe('2099-09-29T15:00:00.000Z');
    });

    it.each(['2099-09-29T15:00:00-03:00', '2099-09-29T15:00:00+0000', '2099-09-29T15:00+01'])(
        'set_order_details recusa dateTime com offset explícito (%s) sem gravar',
        async dateTime => {
            const { provider, stateManager } = makeProvider();
            const result = JSON.parse(await provider.setOrderDetails({ dateTime }, context));
            expect(result.success).toBe(false);
            expect(result.error).toContain('get_available_slots');
            expect(stateManager.saveOrder).not.toHaveBeenCalled();
        },
    );

    it('set_order_details recusa trocar o profissional de uma ordem com itens', async () => {
        const { provider, stateManager, current } = makeProvider();
        await provider.addOrderItem({ serviceId: 's-coleta' }, context);
        const result = JSON.parse(
            await provider.setOrderDetails({ professionalProfileId: 'p2' }, context),
        );
        expect(result.success).toBe(false);
        expect(result.error).toContain('profissional');
        expect(stateManager.saveOrder).toHaveBeenCalledTimes(1);
        expect(current()?.professionalProfileId).toBe('p1');
    });

    it('set_order_details aceita o mesmo profissional da ordem com itens', async () => {
        const { provider, current } = makeProvider();
        await provider.addOrderItem({ serviceId: 's-coleta' }, context);
        const result = JSON.parse(
            await provider.setOrderDetails({ professionalProfileId: 'p1' }, context),
        );
        expect(result.success).toBe(true);
        expect(current()?.professionalProfileId).toBe('p1');
    });

    it('set_order_details recusa profissional que não é do tenant', async () => {
        const { provider, stateManager } = makeProvider();
        const result = JSON.parse(
            await provider.setOrderDetails({ professionalProfileId: 'p-alheio' }, context),
        );
        expect(result.success).toBe(false);
        expect(result.error).toContain('profissional');
        expect(stateManager.saveOrder).not.toHaveBeenCalled();
    });

    it('set_order_details aceita profissional do tenant em ordem sem itens', async () => {
        const { provider, current } = makeProvider();
        const result = JSON.parse(
            await provider.setOrderDetails({ professionalProfileId: 'p2' }, context),
        );
        expect(result.success).toBe(true);
        expect(current()?.professionalProfileId).toBe('p2');
    });

    it('sem conversationId devolve erro', async () => {
        const { provider } = makeProvider();
        const result = JSON.parse(
            await provider.addOrderItem({ serviceId: 's-coleta' }, { tenantId: 't1' }),
        );
        expect(result.success).toBe(false);
    });
});

describe('OrderToolsProvider.submitOrder', () => {
    async function readyOrder(p: ReturnType<typeof makeProvider>) {
        await p.provider.addOrderItem({ serviceId: 's-coleta' }, context);
        await p.provider.addOrderItem({ serviceId: 's-lavagem' }, context);
        await p.provider.setOrderDetails(
            { dateTime: '2099-09-29T15:00:00Z', address: 'Rua A, 1' },
            context,
        );
    }

    it('bloqueia sem horário e não grava', async () => {
        const p = makeProvider();
        await p.provider.addOrderItem({ serviceId: 's-coleta' }, context);
        const result = JSON.parse(await p.provider.submitOrder(context));
        expect(result).toMatchObject({ success: false, missing: ['horário'] });
        expect(p.appointmentRepo.save).not.toHaveBeenCalled();
    });

    it('grava agendamento com itens e snapshots agregados e limpa a ordem', async () => {
        const p = makeProvider();
        await readyOrder(p);

        const result = JSON.parse(await p.provider.submitOrder(context));

        expect(result.success).toBe(true);
        const entity = p.appointmentRepo.save.mock.calls[0][0];
        expect(entity.serviceNameSnapshot).toBe('Coleta ou entrega + Lavagem de Edredom Casal');
        expect(entity.serviceDurationSnapshot).toBe(15);
        expect(entity.totalPrice.getValue()).toBe(50);
        expect(entity.addressSnapshot).toBe('Rua A, 1');
        expect(entity.items).toHaveLength(2);
        expect(p.availability.getAvailableSlots).toHaveBeenCalledWith('t1', 'p1', '2099-09-29', {
            durationMinutes: 15,
        });
        expect(p.current()).toBeNull();
        expect(p.emitter.emit).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'APPOINTMENT_CREATED' }),
        );
    });

    it('grava horário do mesmo dia ainda não passado em Brasília, mesmo já tendo passado em UTC', async () => {
        // 18h UTC = 15h em Brasília.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
        try {
            const p = makeProvider({ freeStarts: ['2026-09-25T17:00:00.000Z'] });
            await p.provider.addOrderItem({ serviceId: 's-coleta' }, context);
            await p.provider.addOrderItem({ serviceId: 's-lavagem' }, context);
            await p.provider.setOrderDetails(
                { dateTime: '2026-09-25T17:00:00.000Z', address: 'Rua A, 1' },
                context,
            );

            const result = JSON.parse(await p.provider.submitOrder(context));

            expect(result.success).toBe(true);
            expect(p.appointmentRepo.save).toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('recusa horário já passado em Brasília mesmo vindo direto da ordem', async () => {
        // 18h UTC = 15h em Brasília; 14h em Brasília já passou.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
        try {
            const p = makeProvider({ freeStarts: ['2026-09-25T14:00:00.000Z'] });
            await p.provider.addOrderItem({ serviceId: 's-coleta' }, context);
            await p.provider.addOrderItem({ serviceId: 's-lavagem' }, context);
            // set_order_details já recusaria isso; escrevemos direto no estado pra
            // testar a checagem de submitOrder isoladamente.
            const order = await p.stateManager.getOrder(context.conversationId);
            await p.stateManager.saveOrder(context.conversationId, context.tenantId, {
                ...order,
                dateTime: '2026-09-25T14:00:00.000Z',
                address: 'Rua A, 1',
            } as never);

            const result = JSON.parse(await p.provider.submitOrder(context));

            expect(result.success).toBe(false);
            expect(p.appointmentRepo.save).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('recusa horário que deixou de estar livre e mantém a ordem', async () => {
        const p = makeProvider({ freeStarts: ['2099-09-29T16:00:00.000Z'] });
        await readyOrder(p);
        const result = JSON.parse(await p.provider.submitOrder(context));
        expect(result.success).toBe(false);
        expect(p.appointmentRepo.save).not.toHaveBeenCalled();
        expect(p.current()?.items).toHaveLength(2);
    });

    it('catálogo mudou: atualiza a ordem, devolve a diferença e não grava', async () => {
        const p = makeProvider();
        await readyOrder(p);
        p.serviceRepo.findManyByTenantId.mockResolvedValue([
            { ...SERVICES[0], getPriceValue: () => 12 },
            SERVICES[1],
        ]);

        const result = JSON.parse(await p.provider.submitOrder(context));

        expect(result.success).toBe(false);
        expect(result.changes[0]).toContain('Coleta ou entrega mudou');
        expect(p.current()?.items[0].price).toBe(12);
        expect(p.appointmentRepo.save).not.toHaveBeenCalled();
    });

    it('ordem com occupiesSchedule desatualizado: avisa, atualiza e não grava', async () => {
        const p = makeProvider();
        await readyOrder(p);
        // Coleta deixou de ocupar agenda depois de entrar na ordem.
        p.serviceRepo.findManyByTenantId.mockResolvedValue([
            { ...SERVICES[0], occupiesSchedule: false },
            SERVICES[1],
        ]);

        const result = JSON.parse(await p.provider.submitOrder(context));

        expect(result.success).toBe(false);
        expect(result.changes).toEqual(['Coleta ou entrega agora não ocupa agenda']);
        expect(p.current()?.items[0].occupiesSchedule).toBe(false);
        expect(p.availability.getAvailableSlots).not.toHaveBeenCalled();
        expect(p.appointmentRepo.save).not.toHaveBeenCalled();
    });

    it('sem mudança relevante, grava a partir da ordem atualizada pelo catálogo', async () => {
        const p = makeProvider();
        await readyOrder(p);
        // Renomear não é mudança a avisar, mas o agendamento sai com o nome atual.
        p.serviceRepo.findManyByTenantId.mockResolvedValue([
            { ...SERVICES[0], name: 'Coleta' },
            SERVICES[1],
        ]);

        const result = JSON.parse(await p.provider.submitOrder(context));

        expect(result.success).toBe(true);
        const entity = p.appointmentRepo.save.mock.calls[0][0];
        expect(entity.serviceNameSnapshot).toBe('Coleta + Lavagem de Edredom Casal');
        expect(entity.items[0].nameSnapshot).toBe('Coleta');
        expect(result.order.itens[0].nome).toBe('Coleta');
    });

    it('colisão no banco (P2002) vira mensagem de horário ocupado e mantém a ordem', async () => {
        const p = makeProvider();
        await readyOrder(p);
        p.appointmentRepo.save.mockRejectedValue(
            Object.assign(new Error('unique'), { code: 'P2002' }),
        );

        const result = JSON.parse(await p.provider.submitOrder(context));

        expect(result).toMatchObject({ success: false, error: expect.stringContaining('ocupado') });
        expect(p.current()?.items).toHaveLength(2);
    });

    it('erro de gravação que não é P2002 propaga e mantém a ordem', async () => {
        const p = makeProvider();
        await readyOrder(p);
        p.appointmentRepo.save.mockRejectedValue(new Error('conexão caiu'));

        await expect(p.provider.submitOrder(context)).rejects.toThrow('conexão caiu');
        expect(p.stateManager.clearOrder).not.toHaveBeenCalled();
        expect(p.current()?.items).toHaveLength(2);
    });

    it('falha ao limpar a ordem depois de gravar ainda devolve sucesso com o id', async () => {
        const p = makeProvider();
        await readyOrder(p);
        p.stateManager.clearOrder.mockRejectedValue(new Error('redis fora'));

        const result = JSON.parse(await p.provider.submitOrder(context));

        expect(result).toMatchObject({ success: true, id: 'appt_1' });
        expect(result.resumo).toBe('Agendado para terça às 15h (29/09/2099)');
    });

    it('falha ao emitir evento depois de gravar ainda devolve sucesso com o id', async () => {
        const p = makeProvider();
        await readyOrder(p);
        p.emitter.emit.mockImplementation(() => {
            throw new Error('listener quebrou');
        });

        const result = JSON.parse(await p.provider.submitOrder(context));

        expect(result).toMatchObject({ success: true, id: 'appt_1' });
    });

    it('ordem só com item que não ocupa agenda busca horário com a duração padrão', async () => {
        const p = makeProvider();
        await p.provider.addOrderItem({ serviceId: 's-lavagem' }, context);
        await p.provider.setOrderDetails({ dateTime: '2099-09-29T15:00:00Z' }, context);

        await p.provider.submitOrder(context);

        expect(p.availability.getAvailableSlots).toHaveBeenCalledWith(
            't1',
            'p1',
            '2099-09-29',
            undefined,
        );
        expect(p.appointmentRepo.save.mock.calls[0][0].serviceDurationSnapshot).toBe(0);
    });
});
