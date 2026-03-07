import { Type } from 'class-transformer';
import {
    IsArray,
    IsDateString,
    IsNotEmpty,
    IsNumber,
    IsOptional,
    IsString,
    ValidateNested,
    ArrayMinSize,
} from 'class-validator';

export class CreateAppointmentItemDto {
    @IsString()
    @IsNotEmpty()
    professionalProfileId!: string;

    @IsString()
    @IsNotEmpty()
    serviceId!: string;

    @IsDateString()
    @IsNotEmpty()
    dateTime!: string;

    @IsNumber()
    @IsOptional()
    price?: number;

    @IsString()
    @IsOptional()
    notes?: string;

    @IsString()
    @IsOptional()
    addressSnapshot?: string;
}

/** Type used by AppointmentsService for create items (same shape as CreateAppointmentItemDto). */
export type PlanItemDto = CreateAppointmentItemDto;

export class CreateAppointmentsDto {
    @IsArray()
    @ArrayMinSize(1, { message: 'At least one appointment is required' })
    @ValidateNested({ each: true })
    @Type(() => CreateAppointmentItemDto)
    items!: CreateAppointmentItemDto[];
}
