import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import {
    NOTIFICATION_REPOSITORY,
    USER_NOTIFICATION_PREFERENCES_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { INotificationRepository } from '@/shared/model/repositories/notification.repository.interface';
import type { IUserNotificationPreferencesRepository } from '@/shared/model/repositories/user-notification-preferences.repository.interface';
import { NotificationEntity } from '@/shared/model/entities/notification.entity';
import type { AppointmentStatusType } from '@/shared/model/value-objects/appointment-status.vo';

@Injectable()
export class AppointmentNotificationService {
    constructor(
        private readonly prisma: PrismaService,
        @Inject(NOTIFICATION_REPOSITORY)
        private readonly notificationRepo: INotificationRepository,
        @Inject(USER_NOTIFICATION_PREFERENCES_REPOSITORY)
        private readonly userPrefsRepo: IUserNotificationPreferencesRepository,
    ) {}

    async notifyStatusChanged(
        appointmentId: string,
        newStatus: AppointmentStatusType,
    ): Promise<void> {
        const appointment = await this.prisma.appointment.findUnique({
            where: { id: appointmentId },
            select: {
                id: true,
                tenantId: true,
                dateTime: true,
                professionalProfile: {
                    select: { userId: true },
                },
            },
        });

        if (!appointment || !appointment.professionalProfile) return;

        const userId = appointment.professionalProfile.userId;
        if (!userId) return;

        const prefs = await this.userPrefsRepo.findByUserId(userId as string);
        const enabled = prefs?.receiveEventStatusNotifications ?? true;
        if (!enabled) return;

        const statusLabel = this.mapStatusToLabel(newStatus);
        const dt = appointment.dateTime;
        const date = dt.toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
        });
        const time = dt.toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
        });

        const title = 'Status do agendamento atualizado';
        const description = `O agendamento de ${date} às ${time} foi ${statusLabel}.`;
        const dateDisplay = `${date} ${time}`;

        const entity = NotificationEntity.create({
            id: `apt-status-${appointment.id}-${Date.now()}`,
            userId,
            title,
            description,
            dateDisplay,
        });

        await this.notificationRepo.save(entity);
    }

    private mapStatusToLabel(status: AppointmentStatusType): string {
        switch (status) {
            case 'confirmed':
                return 'confirmado';
            case 'cancelled':
                return 'cancelado';
            case 'finalized':
                return 'finalizado';
            case 'pending':
            default:
                return 'atualizado';
        }
    }
}
