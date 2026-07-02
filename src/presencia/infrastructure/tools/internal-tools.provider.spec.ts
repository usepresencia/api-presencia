import { describe, it, expect, vi } from 'vitest';
import { InternalToolsProvider } from './internal-tools.provider';

function makePrisma() {
    return {
        appointment: {
            findMany: vi.fn().mockResolvedValue([]),
            findFirst: vi.fn().mockResolvedValue({ id: 'appt-1', tenantId: 'tenant-1' }),
            create: vi.fn().mockResolvedValue({ id: 'appt-1' }),
            update: vi.fn().mockResolvedValue({ id: 'appt-1' }),
            count: vi.fn().mockResolvedValue(0),
        },
        contact: {
            findMany: vi.fn().mockResolvedValue([]),
        },
        professionalProfile: {
            findMany: vi.fn().mockResolvedValue([{ id: 'prof-1', displayName: 'Ana' }]),
        },
    } as unknown as import('@prisma/client').PrismaClient;
}

describe('InternalToolsProvider.getMySchedule', () => {
    it('queries appointments for today when no dates provided', async () => {
        const prisma = makePrisma();
        const provider = new InternalToolsProvider(prisma as any);
        await provider.getMySchedule('tenant-1', 'prof-1', {});
        expect(prisma.appointment.findMany).toHaveBeenCalledOnce();
        const [call] = (prisma.appointment.findMany as ReturnType<typeof vi.fn>).mock.calls;
        expect(call[0].where.tenantId).toBe('tenant-1');
        expect(call[0].where.professionalProfileId).toBe('prof-1');
    });

    it('passes date range when provided', async () => {
        const prisma = makePrisma();
        const provider = new InternalToolsProvider(prisma as any);
        await provider.getMySchedule('tenant-1', 'prof-1', {
            start_date: '2026-07-01',
            end_date: '2026-07-07',
        });
        const [call] = (prisma.appointment.findMany as ReturnType<typeof vi.fn>).mock.calls;
        expect(call[0].where.dateTime.gte).toEqual(new Date('2026-07-01T00:00:00'));
        expect(call[0].where.dateTime.lte).toEqual(new Date('2026-07-07T23:59:59'));
    });
});

describe('InternalToolsProvider.listTeamMembers', () => {
    it('returns id and name for each professional', async () => {
        const prisma = makePrisma();
        const provider = new InternalToolsProvider(prisma as any);
        const result = await provider.listTeamMembers('tenant-1');
        expect(result).toEqual([{ id: 'prof-1', name: 'Ana' }]);
    });
});

describe('InternalToolsProvider.searchContacts', () => {
    it('queries with tenant isolation and icontains', async () => {
        const prisma = makePrisma();
        const provider = new InternalToolsProvider(prisma as any);
        await provider.searchContacts('tenant-1', { query: 'João' });
        const [call] = (prisma.contact.findMany as ReturnType<typeof vi.fn>).mock.calls;
        expect(call[0].where.tenantId).toBe('tenant-1');
        expect(call[0].where.OR).toBeDefined();
    });
});

describe('InternalToolsProvider.createAppointmentInternal', () => {
    it('creates appointment with tenantId and defaults to authenticated professional', async () => {
        const prisma = makePrisma();
        const provider = new InternalToolsProvider(prisma as any);
        await provider.createAppointmentInternal('tenant-1', 'prof-1', {
            contact_id: 'contact-1',
            service_id: 'service-1',
            date_time: '2026-07-10T10:00:00',
        });
        const [call] = (prisma.appointment.create as ReturnType<typeof vi.fn>).mock.calls;
        expect(call[0].data.tenantId).toBe('tenant-1');
        expect(call[0].data.professionalProfileId).toBe('prof-1');
        expect(call[0].data.status).toBe('pending');
    });

    it('uses provided professional_profile_id when given', async () => {
        const prisma = makePrisma();
        const provider = new InternalToolsProvider(prisma as any);
        await provider.createAppointmentInternal('tenant-1', 'prof-1', {
            contact_id: 'contact-1',
            service_id: 'service-1',
            date_time: '2026-07-10T10:00:00',
            professional_profile_id: 'prof-2',
        });
        const [call] = (prisma.appointment.create as ReturnType<typeof vi.fn>).mock.calls;
        expect(call[0].data.professionalProfileId).toBe('prof-2');
    });
});

describe('InternalToolsProvider.rescheduleAppointment', () => {
    it('updates dateTime on the appointment', async () => {
        const prisma = makePrisma();
        const provider = new InternalToolsProvider(prisma as any);
        await provider.rescheduleAppointment('tenant-1', {
            appointment_id: 'appt-1',
            date_time: '2026-07-15T09:00:00',
        });
        const [findCall] = (prisma.appointment.findFirst as ReturnType<typeof vi.fn>).mock.calls;
        expect(findCall[0].where.id).toBe('appt-1');
        expect(findCall[0].where.tenantId).toBe('tenant-1');
        const [updateCall] = (prisma.appointment.update as ReturnType<typeof vi.fn>).mock.calls;
        expect(updateCall[0].where.id).toBe('appt-1');
        expect(updateCall[0].data.dateTime).toEqual(new Date('2026-07-15T09:00:00'));
    });

    it('returns error when appointment not found for tenant', async () => {
        const prisma = makePrisma();
        (prisma.appointment.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        const provider = new InternalToolsProvider(prisma as any);
        const result = (await provider.rescheduleAppointment('tenant-other', {
            appointment_id: 'appt-1',
            date_time: '2026-07-15T09:00:00',
        })) as any;
        expect(result.error).toBeDefined();
        expect(prisma.appointment.update).not.toHaveBeenCalled();
    });
});

describe('InternalToolsProvider.cancelAppointment', () => {
    it('sets status to cancelled', async () => {
        const prisma = makePrisma();
        const provider = new InternalToolsProvider(prisma as any);
        await provider.cancelAppointment('tenant-1', { appointment_id: 'appt-1' });
        const [findCall] = (prisma.appointment.findFirst as ReturnType<typeof vi.fn>).mock.calls;
        expect(findCall[0].where.id).toBe('appt-1');
        expect(findCall[0].where.tenantId).toBe('tenant-1');
        const [updateCall] = (prisma.appointment.update as ReturnType<typeof vi.fn>).mock.calls;
        expect(updateCall[0].where.id).toBe('appt-1');
        expect(updateCall[0].data.status).toBe('cancelled');
    });

    it('sets cancellationReason when provided', async () => {
        const prisma = makePrisma();
        const provider = new InternalToolsProvider(prisma as any);
        await provider.cancelAppointment('tenant-1', {
            appointment_id: 'appt-1',
            cancellation_reason: 'Client no-show',
        });
        const [updateCall] = (prisma.appointment.update as ReturnType<typeof vi.fn>).mock.calls;
        expect(updateCall[0].data.cancellationReason).toBe('Client no-show');
    });

    it('returns error when appointment not found for tenant', async () => {
        const prisma = makePrisma();
        (prisma.appointment.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        const provider = new InternalToolsProvider(prisma as any);
        const result = (await provider.cancelAppointment('tenant-other', {
            appointment_id: 'appt-1',
        })) as any;
        expect(result.error).toBeDefined();
        expect(prisma.appointment.update).not.toHaveBeenCalled();
    });
});

describe('InternalToolsProvider.getTenantSummary', () => {
    it('returns counts for today', async () => {
        const prisma = makePrisma();
        (prisma.appointment.count as ReturnType<typeof vi.fn>).mockResolvedValue(5);
        const provider = new InternalToolsProvider(prisma as any);
        const result = (await provider.getTenantSummary('tenant-1')) as any;
        expect(result.total).toBe(5);
        expect(result.date).toBeDefined();
    });
});
