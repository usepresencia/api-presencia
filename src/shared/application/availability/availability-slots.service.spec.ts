import { AvailabilitySlotsService } from './availability-slots.service';

function makeService(serviceDuration = 30) {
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
                .mockResolvedValue({ durationMinutes: serviceDuration }),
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
