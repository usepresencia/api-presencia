import { IsDateString, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateProfessionalAppointmentDto {
    @IsString()
    @IsNotEmpty()
    contactId!: string;

    @IsString()
    @IsNotEmpty()
    serviceId!: string;

    @IsDateString()
    @IsNotEmpty()
    dateTime!: string;

    @IsString()
    @IsOptional()
    notes?: string;

    @IsNumber()
    @IsOptional()
    price?: number;

    @IsString()
    @IsOptional()
    addressSnapshot?: string;
}
