import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class SearchProfessionalsDto {
    @IsString()
    @IsOptional()
    roleTitle?: string;

    @IsString()
    @IsOptional()
    displayName?: string;

    @Transform(({ value }) => {
        if (value === 'true') return true;
        if (value === 'false') return false;
        return value;
    })
    @IsBoolean()
    @IsOptional()
    isHomeService?: boolean;

    @Transform(({ value }) => {
        if (value === 'true') return true;
        if (value === 'false') return false;
        return value;
    })
    @IsBoolean()
    @IsOptional()
    isInPerson?: boolean;
}
