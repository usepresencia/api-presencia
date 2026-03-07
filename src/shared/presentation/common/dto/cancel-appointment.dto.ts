import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CancelAppointmentDto {
    @IsOptional()
    @IsString()
    @MaxLength(500, { message: 'Motivo de cancelamento deve ter no máximo 500 caracteres' })
    reason?: string;
}
