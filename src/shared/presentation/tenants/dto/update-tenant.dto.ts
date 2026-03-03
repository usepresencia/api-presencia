import { IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class UpdateTenantDto {
    @IsString()
    @IsOptional()
    @MinLength(3, { message: 'Tenant name must be at least 3 characters long' })
    name?: string;

    @IsString()
    @IsOptional()
    @Matches(/^[a-z0-9-]+$/, {
        message: 'Slug must contain only lowercase letters, numbers, and hyphens',
    })
    slug?: string;
}
