import { IsOptional, IsString, IsDateString, IsEnum, IsInt, Min, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export enum EscalationStatus {
    PENDING = 'pending',
    RESOLVED = 'resolved',
}

export enum EscalationReason {
    LEGAL_THREAT = 'legal_threat',
    ABUSIVE_LANGUAGE = 'abusive_language',
    REPEATED_OFF_TOPIC = 'repeated_off_topic',
    TOOL_ERROR_AFTER_RETRIES = 'tool_error_after_retries',
    FRUSTRATED_HIGH = 'frustrated_high',
    DATA_NOT_FOUND = 'data_not_found',
}

export class ListEscalationsQueryDto {
    @IsOptional()
    @IsDateString()
    dateFrom?: string;

    @IsOptional()
    @IsDateString()
    dateTo?: string;

    @IsOptional()
    @IsEnum(EscalationStatus)
    status?: EscalationStatus;

    @IsOptional()
    @IsEnum(EscalationReason)
    reason?: EscalationReason;

    @IsOptional()
    @IsString()
    contactPhone?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number = 1;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    limit?: number = 20;
}

export class EscalationListItemDto {
    id: string;
    tenantId: string;
    contactName: string;
    contactPhone: string;
    reason: string;
    priority: string;
    createdAt: string;
    notificationSentAt?: string;
    resolvedAt?: string;
    resolutionNotes?: string;
    conversationPreview: string[];
}

export class EscalationListResponseDto {
    escalations: EscalationListItemDto[];
    pagination: {
        page: number;
        limit: number;
        total: number;
    };
}

export class EscalationDetailDto {
    id: string;
    tenantId: string;
    conversationId: string;
    contactId?: string;
    contactName: string;
    contactPhone: string;
    reason: string;
    priority: string;
    context: Record<string, any>;
    createdAt: string;
    notificationSentAt?: string;
    resolvedAt?: string;
    resolutionNotes?: string;
    escalationReplied: boolean;
    conversationHistory: Array<{
        sender: string;
        message: string;
        timestamp: string;
    }>;
}

export class ResolveEscalationDto {
    @IsOptional()
    @IsString()
    @MaxLength(1000)
    notes?: string;
}
