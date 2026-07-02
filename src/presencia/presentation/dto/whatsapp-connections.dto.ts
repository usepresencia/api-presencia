import { IsOptional, IsString, IsBoolean, IsIn, IsNotEmpty, Matches } from 'class-validator';
import { Transform } from 'class-transformer';

/** Regex para formato E.164 (ex: +5511999999999) */
const E164_REGEX = /^\+[1-9]\d{1,14}$/;

export class CreateWhatsAppConnectionBodyDto {
    @IsOptional()
    @IsString()
    code?: string;

    @IsString()
    @IsNotEmpty()
    waba_id!: string;

    @IsString()
    @IsNotEmpty()
    phone_number_id!: string;

    @IsOptional()
    @IsIn(['coex', 'embedded_signup', 'platform_exclusive'])
    connection_type?: 'coex' | 'embedded_signup' | 'platform_exclusive';

    @IsOptional()
    @IsString()
    display_name?: string;
}

export class RequestPlatformOTPBodyDto {
    @IsString()
    @IsNotEmpty()
    @Transform(({ value }) => {
        if (typeof value !== 'string') return value;
        const digits = value.replace(/\D/g, '');
        return digits ? `+${digits}` : value;
    })
    @Matches(E164_REGEX, { message: 'O número deve estar no formato E.164 (ex: +5511999999999)' })
    phoneNumber!: string;

    @IsString()
    @IsIn(['SMS', 'VOICE'])
    method!: 'SMS' | 'VOICE';
}

export class VerifyPlatformOTPBodyDto {
    @IsString()
    @IsNotEmpty()
    @Transform(({ value }) => {
        if (typeof value !== 'string') return value;
        const digits = value.replace(/\D/g, '');
        return digits ? `+${digits}` : value;
    })
    @Matches(E164_REGEX, { message: 'O número deve estar no formato E.164 (ex: +5511999999999)' })
    phoneNumber!: string;

    @IsString()
    @IsNotEmpty()
    code!: string;
}

export class UpdateWhatsAppConnectionBodyDto {
    @IsOptional()
    @IsString()
    displayName?: string | null;

    @IsOptional()
    @IsBoolean()
    isDefault?: boolean;
}
