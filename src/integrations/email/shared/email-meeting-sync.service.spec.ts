import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EmailMeetingSyncService } from './email-meeting-sync.service';
import type { MeetingExtraction } from './email-meeting-extractor.service';

const extraction: MeetingExtraction = {
    meetingUrl: 'https://meet.google.com/abc-def-ghi',
    start: '2026-07-10T15:00:00-03:00',
    end: '2026-07-10T16:00:00-03:00',
    subject: 'Alinhamento Q3',
    action: 'created',
    sender: { name: 'Rafael Mendes', email: 'rafael@biopark.com.br' },
};

function makeService(opts: {
    hasConflict?: boolean;
    hasAppointment?: boolean;
    conversation?: { id: string } | null;
}) {
    const upsertBlock = vi.fn().mockResolvedValue({ id: 'blk1' });
    const listBlocksInRange = vi
        .fn()
        .mockResolvedValue(opts.hasConflict ? [{ id: 'conflict' }] : []);

    const blockRepo = { upsertBlock, listBlocksInRange } as any;

    const messageCreate = vi.fn().mockResolvedValue({ id: 'msg1' });
    const messageRepo = { create: messageCreate } as any;

    const domainEventEmit = vi.fn();
    const domainEvents = { emit: domainEventEmit } as any;

    const prisma = {
        conversation: {
            findFirst: vi
                .fn()
                .mockResolvedValue(
                    opts.conversation !== undefined ? opts.conversation : { id: 'conv1' },
                ),
        },
        calendarBlock: {
            deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        appointment: {
            findMany: vi.fn().mockResolvedValue(opts.hasAppointment ? [{ id: 'apt1' }] : []),
        },
    } as any;

    const service = new EmailMeetingSyncService(blockRepo, messageRepo, prisma, domainEvents);
    return { service, upsertBlock, listBlocksInRange, messageCreate, domainEventEmit, prisma };
}

describe('EmailMeetingSyncService', () => {
    beforeEach(() => vi.clearAllMocks());

    it('faz upsert no CalendarBlock quando horário está livre', async () => {
        const { service, upsertBlock, messageCreate } = makeService({});
        await service.sync(extraction, 'prof1', 'tenant1');
        expect(upsertBlock).toHaveBeenCalledWith(
            expect.objectContaining({
                externalEventId: 'https://meet.google.com/abc-def-ghi',
                source: 'gmail-email',
                calendarId: 'gmail-email',
            }),
        );
        expect(messageCreate).toHaveBeenCalled();
    });

    it('não faz upsert quando há conflito de CalendarBlock', async () => {
        const { service, upsertBlock, messageCreate } = makeService({ hasConflict: true });
        await service.sync(extraction, 'prof1', 'tenant1');
        expect(upsertBlock).not.toHaveBeenCalled();
        expect(messageCreate).toHaveBeenCalled();
    });

    it('não faz upsert quando há appointment conflitante', async () => {
        const { service, upsertBlock, messageCreate } = makeService({ hasAppointment: true });
        await service.sync(extraction, 'prof1', 'tenant1');
        expect(upsertBlock).not.toHaveBeenCalled();
        expect(messageCreate).toHaveBeenCalled();
    });

    it('deleta CalendarBlock quando action é cancelled', async () => {
        const { service, prisma, messageCreate } = makeService({});
        await service.sync({ ...extraction, action: 'cancelled' }, 'prof1', 'tenant1');
        expect(prisma.calendarBlock.deleteMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    externalEventId: 'https://meet.google.com/abc-def-ghi',
                }),
            }),
        );
        expect(messageCreate).toHaveBeenCalled();
    });

    it('não envia notificação quando não existe conversa interna', async () => {
        const { service, messageCreate } = makeService({ conversation: null });
        await service.sync(extraction, 'prof1', 'tenant1');
        expect(messageCreate).not.toHaveBeenCalled();
    });

    it('usa provider "outlook-email" como calendarId quando passado', async () => {
        const { service, upsertBlock } = makeService({});
        await service.sync(extraction, 'prof1', 'tenant1', 'outlook-email');
        expect(upsertBlock).toHaveBeenCalledWith(
            expect.objectContaining({ source: 'outlook-email', calendarId: 'outlook-email' }),
        );
    });

    it('reprocessar o mesmo e-mail sem mudanças é idempotente — não reenvia notificação nem trata como conflito', async () => {
        const upsertBlock = vi.fn().mockResolvedValue({ id: 'blk1' });
        const listBlocksInRange = vi.fn().mockResolvedValue([
            {
                id: 'blk1',
                tenantId: 'tenant1',
                professionalProfileId: 'prof1',
                source: 'gmail-email',
                externalEventId: extraction.meetingUrl,
                calendarId: 'gmail-email',
                start: new Date(extraction.start),
                end: new Date(extraction.end),
            },
        ]);
        const blockRepo = { upsertBlock, listBlocksInRange } as any;
        const messageCreate = vi.fn().mockResolvedValue({ id: 'msg1' });
        const messageRepo = { create: messageCreate } as any;
        const domainEvents = { emit: vi.fn() } as any;
        const prisma = {
            conversation: { findFirst: vi.fn().mockResolvedValue({ id: 'conv1' }) },
            calendarBlock: { deleteMany: vi.fn() },
            appointment: { findMany: vi.fn().mockResolvedValue([]) },
        } as any;

        const service = new (await import('./email-meeting-sync.service')).EmailMeetingSyncService(
            blockRepo,
            messageRepo,
            prisma,
            domainEvents,
        );

        await service.sync(extraction, 'prof1', 'tenant1');

        expect(upsertBlock).not.toHaveBeenCalled();
        expect(messageCreate).not.toHaveBeenCalled();
    });

    it('bloco de OUTRA reunião no mesmo horário ainda é tratado como conflito real', async () => {
        const upsertBlock = vi.fn().mockResolvedValue({ id: 'blk2' });
        const listBlocksInRange = vi.fn().mockResolvedValue([
            {
                id: 'blk-outro',
                tenantId: 'tenant1',
                professionalProfileId: 'prof1',
                source: 'google',
                externalEventId: 'outro-evento-diferente',
                calendarId: 'primary',
                start: new Date(extraction.start),
                end: new Date(extraction.end),
            },
        ]);
        const blockRepo = { upsertBlock, listBlocksInRange } as any;
        const messageCreate = vi.fn().mockResolvedValue({ id: 'msg1' });
        const messageRepo = { create: messageCreate } as any;
        const domainEvents = { emit: vi.fn() } as any;
        const prisma = {
            conversation: { findFirst: vi.fn().mockResolvedValue({ id: 'conv1' }) },
            calendarBlock: { deleteMany: vi.fn() },
            appointment: { findMany: vi.fn().mockResolvedValue([]) },
        } as any;

        const service = new (await import('./email-meeting-sync.service')).EmailMeetingSyncService(
            blockRepo,
            messageRepo,
            prisma,
            domainEvents,
        );

        await service.sync(extraction, 'prof1', 'tenant1');

        expect(upsertBlock).not.toHaveBeenCalled();
        expect(messageCreate).toHaveBeenCalled();
    });

    it('usa o verbo "reagendada para" quando detecta reagendamento via bloco próprio anterior, mesmo com action="created"', async () => {
        const upsertBlock = vi.fn().mockResolvedValue({ id: 'blk3' });
        const listBlocksInRange = vi.fn().mockResolvedValue([
            {
                id: 'blk-antigo',
                tenantId: 'tenant1',
                professionalProfileId: 'prof1',
                source: 'gmail-email',
                externalEventId: extraction.meetingUrl,
                calendarId: 'gmail-email',
                start: new Date('2026-07-10T14:00:00-03:00'),
                end: new Date('2026-07-10T15:00:00-03:00'),
            },
        ]);
        const blockRepo = { upsertBlock, listBlocksInRange } as any;
        const messageCreate = vi.fn().mockResolvedValue({ id: 'msg1' });
        const messageRepo = { create: messageCreate } as any;
        const domainEvents = { emit: vi.fn() } as any;
        const prisma = {
            conversation: { findFirst: vi.fn().mockResolvedValue({ id: 'conv1' }) },
            calendarBlock: { deleteMany: vi.fn() },
            appointment: { findMany: vi.fn().mockResolvedValue([]) },
        } as any;

        const service = new (await import('./email-meeting-sync.service')).EmailMeetingSyncService(
            blockRepo,
            messageRepo,
            prisma,
            domainEvents,
        );

        await service.sync({ ...extraction, action: 'created' }, 'prof1', 'tenant1');

        expect(upsertBlock).toHaveBeenCalled();
        expect(messageCreate).toHaveBeenCalledWith(
            'conv1',
            expect.objectContaining({
                contentText: expect.stringContaining('reagendada para'),
            }),
        );
    });
});
