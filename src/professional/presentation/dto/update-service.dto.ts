import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, IsUrl, Min } from 'class-validator';

export class UpdateServiceDto {
    @IsOptional()
    @IsString()
    name?: string;

    @IsOptional()
    @IsString()
    description?: string | null;

    @IsOptional()
    @IsInt()
    @Min(1)
    durationMinutes?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    price?: number;

    @IsOptional()
    @IsUrl()
    imageUrl?: string | null;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}
