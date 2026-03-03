import { IsBoolean, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateAddressDto {
    @IsOptional()
    @IsString()
    @MaxLength(50)
    label?: string | null;

    @IsNotEmpty()
    @IsString()
    @MaxLength(200)
    street: string;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    number?: string | null;

    @IsOptional()
    @IsString()
    @MaxLength(100)
    complement?: string | null;

    @IsOptional()
    @IsString()
    @MaxLength(100)
    neighborhood?: string | null;

    @IsNotEmpty()
    @IsString()
    @MaxLength(100)
    city: string;

    @IsNotEmpty()
    @IsString()
    @MaxLength(2)
    state: string;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    zipCode?: string | null;

    @IsOptional()
    @IsString()
    @MaxLength(2)
    country?: string;

    @IsOptional()
    @IsNumber()
    lat?: number | null;

    @IsOptional()
    @IsNumber()
    lng?: number | null;

    @IsOptional()
    @IsBoolean()
    isPrimary?: boolean;
}
