/**
 * Domain entity: Notification (user notification).
 * Rules: non-empty title and description.
 */
export class NotificationEntity {
    private constructor(
        public readonly id: string,
        public readonly userId: string,
        public readonly title: string,
        public readonly description: string,
        public readonly dateDisplay: string | null,
        public readonly thumbnailUrl: string | null,
        public readonly readAt: Date | null,
    ) {}

    static create(params: {
        id: string;
        userId: string;
        title: string;
        description: string;
        dateDisplay?: string | null;
        thumbnailUrl?: string | null;
    }): NotificationEntity {
        const title = params.title?.trim();
        const description = params.description?.trim();
        if (!title) throw new Error('Título da notificação é obrigatório');
        if (!description) throw new Error('Descrição da notificação é obrigatória');
        return new NotificationEntity(
            params.id,
            params.userId,
            title,
            description,
            params.dateDisplay ?? null,
            params.thumbnailUrl ?? null,
            null,
        );
    }

    static fromPersistence(data: {
        id: string;
        userId: string;
        title: string;
        description: string;
        dateDisplay: string | null;
        thumbnailUrl: string | null;
        readAt?: Date | null;
    }): NotificationEntity {
        return new NotificationEntity(
            data.id,
            data.userId,
            data.title,
            data.description,
            data.dateDisplay,
            data.thumbnailUrl,
            data.readAt ?? null,
        );
    }
}
