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

describe('AvailabilitySlotsService: limites do dia de agenda independentes do fuso do processo', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    const withTz = async (tz: string, fn: () => Promise<void>) => {
        const originalTz = process.env.TZ;
        process.env.TZ = tz;
        try {
            await fn();
        } finally {
            if (originalTz === undefined) {
                delete process.env.TZ;
            } else {
                process.env.TZ = originalTz;
            }
        }
    };

    // Kiritimati (UTC+14) vira o dia antes de 12h UTC: pega um getDay() local no lugar de getUTCDay()
    it.each(['Asia/Tokyo', 'Pacific/Kiritimati'])(
        'inclui um agendamento tarde no dia mesmo com o processo no fuso %s',
        async tz => {
            await withTz(tz, async () => {
                // Relógio fixo antes do dia testado: o filtro de "hoje" não interfere
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(new Date('2026-09-20T12:00:00.000Z'));
                const appointments = [
                    {
                        dateTime: new Date('2026-09-29T19:00:00.000Z'), // 16h em Brasília
                        status: 'confirmed',
                        serviceDurationSnapshot: 30,
                    },
                ];
                const prisma = {
                    professionalAvailability: {
                        // Só responde à terça (2026-09-29): prova o dia da semana em UTC
                        findMany: vi.fn(async (args: { where: { dayOfWeek?: number } }) =>
                            args.where.dayOfWeek === 2
                                ? [{ startTime: '19:00', endTime: '20:00' }]
                                : [],
                        ),
                    },
                };
                const appointmentRepo = {
                    // Emula o filtro dateFrom/dateTo que o Prisma faria de verdade,
                    // pra expor o bug de limites de dia calculados no fuso do processo.
                    findManyByProfessionalProfileId: vi.fn(
                        async (
                            _t: string,
                            _p: string,
                            filters?: { dateFrom?: Date; dateTo?: Date },
                        ) =>
                            appointments.filter(a => {
                                if (
                                    filters?.dateFrom &&
                                    a.dateTime.getTime() < filters.dateFrom.getTime()
                                )
                                    return false;
                                if (
                                    filters?.dateTo &&
                                    a.dateTime.getTime() > filters.dateTo.getTime()
                                )
                                    return false;
                                return true;
                            }),
                    ),
                };
                const service = new AvailabilitySlotsService(
                    prisma as never,
                    { get: vi.fn().mockReturnValue(false) } as never,
                    {
                        findById: vi
                            .fn()
                            .mockResolvedValue({ tenantId: 't1', allowOverrun: false }),
                    } as never,
                    appointmentRepo as never,
                    { findByIdAndProfessionalId: vi.fn().mockResolvedValue(undefined) } as never,
                    { listBlocksInRange: vi.fn().mockResolvedValue([]) } as never,
                );

                const result = await service.getAvailableSlots('t1', 'p1', '2026-09-29');

                expect(result.standardStarts).toEqual(['2026-09-29T19:30:00.000Z']);
                expect(prisma.professionalAvailability.findMany).toHaveBeenCalledWith({
                    where: { professionalProfileId: 'p1', dayOfWeek: 2 },
                });
            });
        },
    );

    it('getTotalHoursInRange não infla o intervalo de um único dia no fuso de Tóquio (UTC+9)', async () => {
        await withTz('Asia/Tokyo', async () => {
            // Uma janela de 1h por dia da semana, pra isolar o bug de contar dias
            // a mais (o desalinhamento de dayOfWeek não afeta a soma aqui).
            const rows = [0, 1, 2, 3, 4, 5, 6].map(dayOfWeek => ({
                dayOfWeek,
                startTime: '09:00',
                endTime: '10:00',
            }));
            const prisma = {
                professionalAvailability: { findMany: vi.fn().mockResolvedValue(rows) },
            };
            const service = new AvailabilitySlotsService(
                prisma as never,
                { get: vi.fn().mockReturnValue(false) } as never,
                {
                    findById: vi.fn().mockResolvedValue({ tenantId: 't1', allowOverrun: false }),
                } as never,
                { findManyByProfessionalProfileId: vi.fn().mockResolvedValue([]) } as never,
                { findByIdAndProfessionalId: vi.fn().mockResolvedValue(undefined) } as never,
                { listBlocksInRange: vi.fn().mockResolvedValue([]) } as never,
            );

            const hours = await service.getTotalHoursInRange(
                't1',
                'p1',
                new Date('2026-09-29T00:00:00.000Z'),
                new Date('2026-09-29T23:59:59.999Z'),
            );

            expect(hours).toBe(1);
        });
    });
});
