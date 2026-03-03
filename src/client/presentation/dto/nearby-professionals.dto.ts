import { Type } from 'class-transformer';
import { IsNumber, IsOptional, Min, Max } from 'class-validator';

export class NearbyProfessionalsDto {
    @Type(() => Number)
    @IsNumber()
    @Min(-90, { message: 'Latitude must be between -90 and 90' })
    @Max(90, { message: 'Latitude must be between -90 and 90' })
    lat!: number;

    @Type(() => Number)
    @IsNumber()
    @Min(-180, { message: 'Longitude must be between -180 and 180' })
    @Max(180, { message: 'Longitude must be between -180 and 180' })
    lng!: number;

    @Type(() => Number)
    @IsNumber()
    @IsOptional()
    @Min(0.1, { message: 'Radius must be greater than 0' })
    radius?: number;

    @Type(() => Number)
    @IsNumber()
    @IsOptional()
    @Min(1, { message: 'Limit must be at least 1' })
    @Max(100, { message: 'Limit must not exceed 100' })
    limit?: number;
}
