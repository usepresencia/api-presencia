import { IsBoolean, IsOptional, IsString, IsUrl, IsArray, MaxLength } from 'class-validator';

export class UpdateProfessionalProfileDto {
    @IsOptional()
    @IsString()
    @MaxLength(200)
    displayName?: string;

    @IsOptional()
    @IsUrl()
    photoUrl?: string | null;

    @IsOptional()
    @IsString()
    @MaxLength(100)
    roleTitle?: string | null;

    @IsOptional()
    @IsString()
    @MaxLength(2000)
    bio?: string | null;

    @IsOptional()
    @IsBoolean()
    isSponsor?: boolean;

    @IsOptional()
    @IsBoolean()
    isHomeService?: boolean;

    @IsOptional()
    @IsBoolean()
    isInPerson?: boolean;

    @IsOptional()
    @IsBoolean()
    allowOverrun?: boolean;

    @IsOptional()
    @IsString()
    @MaxLength(50)
    badgeText?: string | null;

    @IsOptional()
    @IsUrl()
    shareProfileUrl?: string | null;

    @IsOptional()
    @IsArray()
    @IsUrl({}, { each: true })
    portfolioImageUrls?: string[];
}
