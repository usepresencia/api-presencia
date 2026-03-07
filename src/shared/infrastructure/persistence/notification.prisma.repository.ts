import { Injectable } from '@nestjs/common';
import { NotificationEntity } from '@/shared/model/entities/notification.entity';
import type { INotificationRepository } from '@/shared/model/repositories/notification.repository.interface';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

@Injectable()
export class NotificationPrismaRepository implements INotificationRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findManyByUserId(
        userId: string,
        take = 50,
        tenantId?: string | null,
    ): Promise<NotificationEntity[]> {
        const where: { userId: string; tenantId?: string } = { userId };
        if (tenantId != null) where.tenantId = tenantId;
        const list = await this.prisma.notification.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take,
        });
        type NotificationRow = Parameters<typeof NotificationEntity.fromPersistence>[0];
        return list.map(n =>
            NotificationEntity.fromPersistence({
                ...n,
                dateDisplay: n.dateDisplay ?? null,
                thumbnailUrl: n.thumbnailUrl ?? null,
                readAt: n.readAt ?? null,
            } as NotificationRow),
        );
    }

    async markAsRead(id: string, userId: string): Promise<void> {
        await this.prisma.notification.updateMany({
            where: { id, userId },
            data: { readAt: new Date() },
        });
    }

    async save(entity: NotificationEntity): Promise<void> {
        await this.prisma.notification.create({
            data: {
                id: entity.id,
                userId: entity.userId,
                title: entity.title,
                description: entity.description,
                dateDisplay: entity.dateDisplay ?? undefined,
                thumbnailUrl: entity.thumbnailUrl ?? undefined,
            },
        });
    }
}
