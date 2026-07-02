import { describe, it, expect, vi } from 'vitest';
import { CalendarBlockPrismaRepository } from './calendar-block.prisma.repository';

describe('CalendarBlockPrismaRepository.deleteByExternalEventId', () => {
    it('remove o bloco pela chave única professionalProfileId+externalEventId+calendarId', async () => {
        const deleteFn = vi.fn().mockResolvedValue({ id: 'blk1' });
        const prisma = { calendarBlock: { delete: deleteFn } } as any;
        const repo = new CalendarBlockPrismaRepository(prisma);

        await repo.deleteByExternalEventId('prof1', 'evt1', 'primary');

        expect(deleteFn).toHaveBeenCalledWith({
            where: {
                professionalProfileId_externalEventId_calendarId: {
                    professionalProfileId: 'prof1',
                    externalEventId: 'evt1',
                    calendarId: 'primary',
                },
            },
        });
    });

    it('não lança quando o bloco já não existe (P2025)', async () => {
        const deleteFn = vi.fn().mockRejectedValue({ code: 'P2025' });
        const prisma = { calendarBlock: { delete: deleteFn } } as any;
        const repo = new CalendarBlockPrismaRepository(prisma);

        await expect(
            repo.deleteByExternalEventId('prof1', 'evt1', 'primary'),
        ).resolves.toBeUndefined();
    });
});
