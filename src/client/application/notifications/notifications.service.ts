import { Inject, Injectable } from '@nestjs/common';
import type { INotificationRepository } from '@/shared/model/repositories/notification.repository.interface';
import { NOTIFICATION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { NotificationItemDto } from '@/shared/presentation/common/dto/notification.dto';

@Injectable()
export class NotificationsService {
    constructor(
        @Inject(NOTIFICATION_REPOSITORY)
        private readonly notificationRepo: INotificationRepository,
    ) {}

    async list(tenantId: string | null, userId: string): Promise<NotificationItemDto[]> {
        const list = await this.notificationRepo.findManyByUserId(
            userId,
            50,
            tenantId ?? undefined,
        );
        return list.map(n => ({
            id: n.id,
            title: n.title,
            description: n.description,
            dateDisplay: n.dateDisplay ?? '',
            thumbnailUrl: n.thumbnailUrl,
            readAt: n.readAt ? n.readAt.toISOString() : null,
        }));
    }

    async markAsRead(userId: string, notificationId: string): Promise<void> {
        await this.notificationRepo.markAsRead(notificationId, userId);
    }
}
