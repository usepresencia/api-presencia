import { IsBoolean, IsOptional } from 'class-validator';

export class NotificationPreferencesDto {
    receiveRemindersOnConfirm!: boolean;
    receiveEventStatusNotifications!: boolean;
}

export class UpdateNotificationPreferencesDto {
    @IsOptional()
    @IsBoolean()
    receiveRemindersOnConfirm?: boolean;

    @IsOptional()
    @IsBoolean()
    receiveEventStatusNotifications?: boolean;
}
