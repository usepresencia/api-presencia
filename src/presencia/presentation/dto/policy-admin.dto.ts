import { IsString, IsBoolean, IsNumber, IsOptional, IsArray, Min, Max } from 'class-validator';

/**
 * Policy Management DTOs para admin
 */

export class GetPoliciesResponseDto {
    id: string;
    tenantId: string;
    businessContext: string;
    escalationAdminPhones: string[];

    operational: {
        maxAdvanceBookingDays: number;
        minAdvanceBookingDays: number;
        allowReschedule: boolean;
        maxReschedules: number;
        rescheduleDeadlineHours: number;
        allowCancellation: boolean;
        cancellationDeadlineHours: number;
    };

    content: {
        forbiddenTopics: string[];
    };

    escalation: {
        escalateOnLegalThreat: boolean;
        abusiveLanguageThreshold: number;
        offTopicThreshold: number;
        toolErrorThreshold: number;
        frustratedHighThreshold: number;
        dataNotFoundThreshold: number;
    };

    updatedAt: string;
}

export class UpdateBusinessContextDto {
    @IsString()
    context: string;
}

export class UpdateBookingPolicyDto {
    @IsOptional()
    @IsNumber()
    @Min(1)
    @Max(365)
    maxAdvanceBookingDays?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    minAdvanceBookingDays?: number;

    @IsOptional()
    @IsBoolean()
    allowReschedule?: boolean;

    @IsOptional()
    @IsNumber()
    @Min(1)
    maxReschedules?: number;

    @IsOptional()
    @IsNumber()
    @Min(1)
    rescheduleDeadlineHours?: number;
}

export class UpdateCancellationPolicyDto {
    @IsOptional()
    @IsBoolean()
    allowCancellation?: boolean;

    @IsOptional()
    @IsNumber()
    @Min(1)
    cancellationDeadlineHours?: number;
}

export class UpdateEscalationPolicyDto {
    @IsOptional()
    @IsBoolean()
    escalateOnLegalThreat?: boolean;

    @IsOptional()
    @IsNumber()
    @Min(1)
    @Max(10)
    abusiveLanguageThreshold?: number;

    @IsOptional()
    @IsNumber()
    @Min(1)
    @Max(10)
    offTopicThreshold?: number;

    @IsOptional()
    @IsNumber()
    @Min(1)
    @Max(10)
    toolErrorThreshold?: number;

    @IsOptional()
    @IsNumber()
    @Min(1)
    @Max(10)
    frustratedHighThreshold?: number;

    @IsOptional()
    @IsNumber()
    @Min(1)
    @Max(10)
    dataNotFoundThreshold?: number;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    escalationAdminPhones?: string[];
}

export class UpdateContentPolicyDto {
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    forbiddenTopics?: string[];
}

export class UpdatePolicyResponseDto {
    id: string;
    tenantId: string;
    updatedAt: string;
    message: string;
}
