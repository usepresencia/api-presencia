import type { NotificationEntity } from '@/shared/model/entities/notification.entity';

/**
 * Contrato de repositório de notificação (Model / Domain).
 * A implementação em infraestrutura usa Prisma.
 */
export interface INotificationRepository {
    findManyByUserId(
        userId: string,
        take?: number,
        tenantId?: string | null,
    ): Promise<NotificationEntity[]>;

    save(entity: NotificationEntity): Promise<void>;

    markAsRead(id: string, userId: string): Promise<void>;
}
