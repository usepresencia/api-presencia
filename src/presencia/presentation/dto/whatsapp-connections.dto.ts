import { IsOptional, IsString, IsBoolean, IsIn } from 'class-validator';

export class CreateWhatsAppConnectionBodyDto {
    @IsString()
    code!: string;

    @IsString()
    waba_id!: string;

    @IsString()
    phone_number_id!: string;

    @IsOptional()
    @IsIn(['coex', 'embedded_signup'])
    connection_type?: 'coex' | 'embedded_signup';
}

export class UpdateWhatsAppConnectionBodyDto {
    @IsOptional()
    @IsString()
    displayName?: string | null;

    @IsOptional()
    @IsBoolean()
    isDefault?: boolean;
}
