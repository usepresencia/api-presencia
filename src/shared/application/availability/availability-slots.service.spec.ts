import { AvailabilitySlotsService } from './availability-slots.service';

function makeService(serviceDuration = 30, occupiesSchedule = true) {
    const prisma = {
        professionalAvailability: {
            findMany: vi.fn().mockResolvedValue([{ startTime: '09:00', endTime: '10:00' }]),
        },
    };
    return new AvailabilitySlotsService(
        prisma as never,
        { get: vi.fn().mockReturnValue(false) } as never,
        {
            findById: vi.fn().mockResolvedValue({ tenantId: 't1', allowOverrun: false }),
        } as never,
        { findManyByProfessionalProfileId: vi.fn().mockResolvedValue([]) } as never,
        {
            findByIdAndProfessionalId: vi
                .fn()
                .mockResolvedValue({ durationMinutes: serviceDuration, occupiesSchedule }),
        } as never,
        { listBlocksInRange: vi.fn().mockResolvedValue([]) } as never,
    );
}

describe('AvailabilitySlotsService: durationMinutes explícito', () => {
    it('usa durationMinutes em vez da duração do serviço', async () => {
        const result = await makeService(15).getAvailableSlots('t1', 'p1', '2026-09-29', {
            serviceId: 's1',
            durationMinutes: 60,
        });
        expect(result.standardStarts).toEqual(['2026-09-29T09:00:00.000Z']);
    });

    it('sem durationMinutes continua usando a duração do serviço', async () => {
        const result = await makeService(15).getAvailableSlots('t1', 'p1', '2026-09-29', {
            serviceId: 's1',
        });
        expect(result.standardStarts).toEqual([
            '2026-09-29T09:00:00.000Z',
            '2026-09-29T09:30:00.000Z',
        ]);
    });
});

describe('AvailabilitySlotsService: serviço que não ocupa agenda', () => {
    it('usa a duração padrão em vez do prazo do serviço', async () => {
        const result = await makeService(2880, false).getAvailableSlots('t1', 'p1', '2026-09-29', {
            serviceId: 's2',
        });
        expect(result.standardStarts).toEqual([
            '2026-09-29T09:00:00.000Z',
            '2026-09-29T09:30:00.000Z',
        ]);
    });
});

describe('AvailabilitySlotsService: descarta horários passados no dia de hoje', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('no dia de hoje em Brasília, descarta inícios anteriores a agendaNow', async () => {
        // 12:15 UTC = 9h15 em Brasília: janela é 9h-10h, então só sobra 9h30 no padrão.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-29T12:15:00.000Z'));

        const result = await makeService(15).getAvailableSlots('t1', 'p1', '2026-09-29', {
            serviceId: 's1',
        });

        expect(result.standardStarts).toEqual(['2026-09-29T09:30:00.000Z']);
        expect(result.quickFitStarts).not.toContain('2026-09-29T09:00:00.000Z');
        expect(result.quickFitStarts).not.toContain('2026-09-29T09:10:00.000Z');
        expect(result.quickFitStarts[0]).toBe('2026-09-29T09:15:00.000Z');
    });

    it('descarta o início do minuto atual quando já passaram segundos dele', async () => {
        // 12:15:40 UTC = 9h15m40s em Brasília: o slot de 9h15 já começou há 40s.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-29T12:15:40.000Z'));

        const result = await makeService(15).getAvailableSlots('t1', 'p1', '2026-09-29', {
            serviceId: 's1',
        });

        expect(result.quickFitStarts).not.toContain('2026-09-29T09:15:00.000Z');
        expect(result.quickFitStarts[0]).toBe('2026-09-29T09:20:00.000Z');
    });

    it('em dia futuro, não descarta nada mesmo com o relógio adiantado', async () => {
        // 12:15 UTC de 29/09 = 9h15 em Brasília: 30/09 continua sendo dia futuro.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-29T12:15:00.000Z'));

        const result = await makeService(15).getAvailableSlots('t1', 'p1', '2026-09-30', {
            serviceId: 's1',
        });

        expect(result.standardStarts).toEqual([
            '2026-09-30T09:00:00.000Z',
            '2026-09-30T09:30:00.000Z',
        ]);
    });
});
