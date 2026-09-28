import { CalendarBlockPrismaRepository } from './google-calendar.prisma.repository';

describe('CalendarBlockPrismaRepository.deleteGoogleBlocksNotIn', () => {
    it('remove só blocos do Google da janela [início, fim) fora da lista mantida', async () => {
        const deleteMany = vi.fn().mockResolvedValue({ count: 2 });
        const repo = new CalendarBlockPrismaRepository({ calendarBlock: { deleteMany } } as never);
        const windowStart = new Date('2026-09-24T12:00:00.000Z');
        const windowEnd = new Date('2026-10-25T12:00:00.000Z');

        const removed = await repo.deleteGoogleBlocksNotIn({
            tenantId: 't1',
            professionalProfileId: 'p1',
            calendarId: 'primary',
            windowStart,
            windowEnd,
            keepEventIds: ['g1'],
        });

        expect(removed).toBe(2);
        // timeMax do Google é exclusivo: o fim da janela também é
        expect(deleteMany).toHaveBeenCalledWith({
            where: {
                tenantId: 't1',
                professionalProfileId: 'p1',
                calendarId: 'primary',
                source: 'google',
                start: { gte: windowStart, lt: windowEnd },
                externalEventId: { notIn: ['g1'] },
            },
        });
    });
});
