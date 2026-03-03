import { IsNotEmpty, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

export class CreateProfessionalProfileDto {
    @IsNotEmpty({ message: 'displayName é obrigatório' })
    @IsString()
    @MaxLength(200)
    displayName: string;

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
}
