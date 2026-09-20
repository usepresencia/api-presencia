import { AutomationActivityListener } from './automation-activity.listener';
import type { IDomainEvent } from '../../domain/domain-event.types';

describe('AutomationActivityListener', () => {
    let prisma: {
        appointment: { findUnique: ReturnType<typeof vi.fn> };
        automationActivityEvent: { create: ReturnType<typeof vi.fn> };
    };
    let listener: AutomationActivityListener;

    const apt = {
        professionalProfileId: 'prof_1',
        serviceNameSnapshot: 'Corte de cabelo',
        dateTime: new Date('2026-09-21T15:00:00'),
        contact: { name: 'Maria' },
        service: { name: 'Corte de cabelo' },
    };

    beforeEach(() => {
        prisma = {
            appointment: { findUnique: vi.fn().mockResolvedValue(apt) },
            automationActivityEvent: { create: vi.fn().mockResolvedValue({}) },
        };
        listener = new AutomationActivityListener(prisma as never);
    });

    function event(overrides: Partial<IDomainEvent>): IDomainEvent {
        return {
            type: 'APPOINTMENT_CREATED',
            tenantId: 'tenant_1',
            contactId: 'contact_1',
            appointmentId: 'apt_1',
            occurredAt: new Date('2026-09-20T10:00:00'),
            payload: {},
            source: 'PRESENCIA',
            ...overrides,
        };
    }

    it('registra evento de recepção quando a IA cria um agendamento', async () => {
        await listener.handle(event({ type: 'APPOINTMENT_CREATED' }));

        expect(prisma.automationActivityEvent.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                tenantId: 'tenant_1',
                professionalProfileId: 'prof_1',
                channel: 'PRESENCIA',
                description: expect.stringContaining('Agendamento criado'),
            }),
        });
    });

    it('registra evento de recepção quando a IA confirma um agendamento', async () => {
        await listener.handle(event({ type: 'APPOINTMENT_CONFIRMED' }));

        expect(prisma.automationActivityEvent.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ description: expect.stringContaining('confirmado') }),
        });
    });

    it('registra evento de recepção quando a IA cancela um agendamento', async () => {
        await listener.handle(event({ type: 'APPOINTMENT_CANCELLED' }));

        expect(prisma.automationActivityEvent.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ description: expect.stringContaining('cancelado') }),
        });
    });

    it('registra evento de recepção quando a IA remarca um agendamento, usando a nova data', async () => {
        await listener.handle(
            event({
                type: 'APPOINTMENT_RESCHEDULED',
                payload: { newDateTime: '2026-09-25T09:00:00' },
            }),
        );

        expect(prisma.automationActivityEvent.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ description: expect.stringContaining('remarcado') }),
        });
    });

    it('ignora eventos de tipos não relacionados a agendamento (ex.: MESSAGE_INBOUND)', async () => {
        await listener.handle(event({ type: 'MESSAGE_INBOUND', appointmentId: undefined }));

        expect(prisma.automationActivityEvent.create).not.toHaveBeenCalled();
    });

    it('ignora eventos de agendamento sem appointmentId', async () => {
        await listener.handle(event({ type: 'APPOINTMENT_CREATED', appointmentId: undefined }));

        expect(prisma.appointment.findUnique).not.toHaveBeenCalled();
        expect(prisma.automationActivityEvent.create).not.toHaveBeenCalled();
    });

    it('não propaga erro quando o registro falha (não pode derrubar o fluxo de agendamento)', async () => {
        prisma.automationActivityEvent.create.mockRejectedValue(new Error('db down'));

        await expect(
            listener.handle(event({ type: 'APPOINTMENT_CREATED' })),
        ).resolves.toBeUndefined();
    });

    it('não registra nada quando o agendamento não é encontrado', async () => {
        prisma.appointment.findUnique.mockResolvedValue(null);

        await listener.handle(event({ type: 'APPOINTMENT_CREATED' }));

        expect(prisma.automationActivityEvent.create).not.toHaveBeenCalled();
    });
});
