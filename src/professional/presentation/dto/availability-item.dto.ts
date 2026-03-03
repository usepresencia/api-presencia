import { Type } from 'class-transformer';
import { IsArray, IsInt, IsString, Max, Min, ValidateNested } from 'class-validator';

export class AvailabilityItemDto {
    @IsInt()
    @Min(0)
    @Max(6)
    dayOfWeek: number;

    @IsString()
    startTime: string;

    @IsString()
    endTime: string;
}

export class PutAvailabilityDto {
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => AvailabilityItemDto)
    items!: AvailabilityItemDto[];
}
