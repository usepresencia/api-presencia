import { IsArray, IsEmail, IsEnum, IsOptional, IsString } from 'class-validator';
import { ContactStage } from '@prisma/client';

export class CreateContactDto {
    @IsOptional()
    @IsString()
    name?: string;

    @IsOptional()
    @IsEmail()
    email?: string;

    @IsOptional()
    @IsString()
    phoneE164?: string;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    tags?: string[];

    @IsOptional()
    @IsEnum(ContactStage as object)
    stage?: ContactStage;
}
