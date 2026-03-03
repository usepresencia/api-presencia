import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DomainEventEmitterService } from '@/presencia/application/events/domain-event-emitter.service';

export const VALID_SIGNALS = [
    'on_time',
    'late',
    'no_show_unreported',
    'easy_client',
    'difficult_client',
    'great_client',
] as const;

export type ProfessionalSignalType = (typeof VALID_SIGNALS)[number];

export interface SubmitSignalDto {
    signals: ProfessionalSignalType[];
}

@Injectable()
export class AppointmentSignalService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly domainEventEmitter: DomainEventEmitterService,
    ) {}

    async submitSignal(
        tenantId: string,
        appointmentId: string,
        dto: SubmitSignalDto,
    ): Promise<void> {
        const appointment = await this.prisma.appointment.findFirst({
            where: { id: appointmentId, tenantId },
            select: { id: true, contactId: true, status: true, tenantId: true },
        });

        if (!appointment) {
            throw new NotFoundException('Agendamento não encontrado');
        }

        const invalidSignals = dto.signals.filter(
            s => !VALID_SIGNALS.includes(s as ProfessionalSignalType),
        );
        if (invalidSignals.length > 0) {
            throw new NotFoundException(`Sinais inválidos: ${invalidSignals.join(', ')}`);
        }

        this.domainEventEmitter.emit({
            type: 'PROFESSIONAL_SIGNAL',
            tenantId,
            contactId: appointment.contactId ?? undefined,
            appointmentId: appointment.id,
            occurredAt: new Date(),
            payload: {
                signals: dto.signals,
                appointmentStatus: appointment.status,
            },
            source: 'PROFESSIONAL',
        });

        if (dto.signals.includes('no_show_unreported')) {
            this.domainEventEmitter.emit({
                type: 'APPOINTMENT_NO_SHOW',
                tenantId,
                contactId: appointment.contactId ?? undefined,
                appointmentId: appointment.id,
                occurredAt: new Date(),
                payload: {},
                source: 'PROFESSIONAL',
            });
        }
    }
}
