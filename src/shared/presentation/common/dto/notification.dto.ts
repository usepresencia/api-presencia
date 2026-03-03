/**
 * DTO for a notification item in lists.
 */
export interface NotificationItemDto {
    id: string;
    title: string;
    description: string;
    dateDisplay: string;
    thumbnailUrl: string | null;
    readAt: string | null;
}
