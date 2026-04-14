import {
    Controller,
    Get,
    Post,
    Delete,
    Param,
    Body,
    UseGuards,
    NotFoundException,
    ForbiddenException,
    HttpCode,
    HttpStatus,
} from '@nestjs/common';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { TenantContext } from '@/shared/infrastructure/auth/tenant-context.decorator';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

const META_TEMPLATE_CATEGORIES = ['MARKETING', 'UTILITY', 'AUTHENTICATION'] as const;

class CreateWhatsAppTemplateDto {
    @IsString()
    @IsNotEmpty()
    @Matches(/^[a-z0-9_]{1,512}$/, {
        message: 'name inválido: apenas letras minúsculas, números e underscores (máx. 512)',
    })
    name!: string;

    @IsString()
    @IsNotEmpty()
    @Matches(/^[a-z]{2,3}(_[A-Z]{2,3})?$/, {
        message: 'language inválido (ex: pt_BR, en_US)',
    })
    language!: string;

    @IsString()
    @IsNotEmpty()
    @Matches(/^\d+$/, { message: 'waba_id deve ser numérico' })
    waba_id!: string;

    @IsOptional()
    @IsString()
    @IsIn(META_TEMPLATE_CATEGORIES, {
        message: `category deve ser um de: ${META_TEMPLATE_CATEGORIES.join(', ')}`,
    })
    category?: string;

    @IsOptional()
    @IsString()
    @MaxLength(1024, { message: 'bodyText não pode exceder 1024 caracteres' })
    bodyText?: string;
}

@Controller('whatsapp/templates')
@UseGuards(FirebaseAuthGuard, TenantIsolationGuard, TenantEntitlementGuard, PlatformAccessGuard)
export class WhatsAppTemplatesController {
    constructor(private readonly prisma: PrismaService) {}

    @Get()
    async listTemplates(@TenantContext() ctx: { tenantId: string; isSandbox: boolean }) {
        if (!ctx.isSandbox) {
            throw new ForbiddenException('Templates são exclusivos do ambiente sandbox');
        }

        const rows = await this.prisma.whatsAppTemplate.findMany({
            where: { isActive: true },
            orderBy: { createdAt: 'desc' },
        });
        return rows.map(r => ({
            id: r.id,
            name: r.name,
            language: r.language,
            wabaId: r.wabaId,
            category: r.category,
            bodyText: r.bodyText,
            createdAt: r.createdAt.toISOString(),
        }));
    }

    @Post()
    async createTemplate(
        @TenantContext() ctx: { tenantId: string; isSandbox: boolean },
        @Body() body: CreateWhatsAppTemplateDto,
    ) {
        if (!ctx.isSandbox) {
            throw new ForbiddenException('Templates são exclusivos do ambiente sandbox');
        }

        const row = await this.prisma.whatsAppTemplate.create({
            data: {
                name: body.name,
                language: body.language,
                wabaId: body.waba_id,
                category: body.category ?? null,
                bodyText: body.bodyText ?? null,
            },
        });
        return {
            id: row.id,
            name: row.name,
            language: row.language,
            wabaId: row.wabaId,
            category: row.category,
            bodyText: row.bodyText,
            createdAt: row.createdAt.toISOString(),
        };
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    async removeTemplate(
        @TenantContext() ctx: { tenantId: string; isSandbox: boolean },
        @Param('id') id: string,
    ) {
        if (!ctx.isSandbox) {
            throw new ForbiddenException('Templates são exclusivos do ambiente sandbox');
        }

        const row = await this.prisma.whatsAppTemplate.findUnique({ where: { id } });
        if (!row) throw new NotFoundException('Template não encontrado');
        await this.prisma.whatsAppTemplate.delete({ where: { id } });
    }
}
