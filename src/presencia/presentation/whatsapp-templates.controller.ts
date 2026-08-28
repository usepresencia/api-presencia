import {
    Controller,
    Get,
    Post,
    Delete,
    Param,
    Body,
    UseGuards,
    NotFoundException,
    BadRequestException,
    HttpCode,
    HttpStatus,
    Inject,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { TenantContext } from '@/shared/infrastructure/auth/tenant-context.decorator';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { MetaWhatsAppClient } from '../infrastructure/channels/whatsapp/meta-whatsapp.client';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';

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

    /** Só usado no caminho sandbox — no caminho real o WABA vem da conexão do tenant. */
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
    constructor(
        private readonly prisma: PrismaService,
        private readonly metaClient: MetaWhatsAppClient,
        private readonly config: ConfigService,
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
    ) {}

    @Get()
    async listTemplates(@TenantContext() ctx: { tenantId: string; isSandbox: boolean }) {
        if (ctx.isSandbox) {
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

        const resolved = await this.resolveWabaAndToken(ctx.tenantId);
        if (!resolved) return [];

        const templates = await this.metaClient.getMessageTemplates(
            resolved.wabaId,
            resolved.token,
        );
        return (templates ?? []).map(t => ({
            id: t.name,
            name: t.name,
            language: t.language,
            category: t.category,
            bodyText: null,
            status: t.status,
        }));
    }

    @Post()
    async createTemplate(
        @TenantContext() ctx: { tenantId: string; isSandbox: boolean },
        @Body() body: CreateWhatsAppTemplateDto,
    ) {
        if (ctx.isSandbox) {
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

        const resolved = await this.resolveWabaAndToken(ctx.tenantId);
        if (!resolved) {
            throw new BadRequestException('Conecte um número WhatsApp antes de criar templates.');
        }

        const result = await this.metaClient.createMessageTemplate(
            resolved.wabaId,
            resolved.token,
            {
                name: body.name,
                language: body.language,
                category: body.category ?? 'UTILITY',
                bodyText: body.bodyText,
            },
        );
        if (!result.ok) {
            throw new BadRequestException(result.errorUserMsg ?? result.errorMessage);
        }
        return {
            id: result.id,
            name: body.name,
            language: body.language,
            category: result.category,
            bodyText: body.bodyText ?? null,
            status: result.status,
        };
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    async removeTemplate(
        @TenantContext() ctx: { tenantId: string; isSandbox: boolean },
        @Param('id') id: string,
    ) {
        if (ctx.isSandbox) {
            const row = await this.prisma.whatsAppTemplate.findUnique({ where: { id } });
            if (!row) throw new NotFoundException('Template não encontrado');
            await this.prisma.whatsAppTemplate.delete({ where: { id } });
            return;
        }

        const resolved = await this.resolveWabaAndToken(ctx.tenantId);
        if (!resolved) {
            throw new BadRequestException('Conecte um número WhatsApp antes de remover templates.');
        }
        // No caminho real, `id` é o nome do template — a Meta identifica templates
        // por nome no delete, não por um id interno.
        const ok = await this.metaClient.deleteMessageTemplate(resolved.wabaId, resolved.token, id);
        if (!ok) {
            throw new BadRequestException('Falha ao remover o template na Meta.');
        }
    }

    /** Resolve WABA + token da conexão default do tenant. Null se não há conexão. */
    private async resolveWabaAndToken(
        tenantId: string,
    ): Promise<{ wabaId: string; token: string } | null> {
        const connection = await this.connectionRepo.findDefaultByTenantId(tenantId);
        if (!connection) return null;
        const token = connection.accessToken || this.config.get<string>('META_SYSTEM_USER_TOKEN');
        if (!token) return null;
        return { wabaId: connection.whatsAppBusinessAccountId, token };
    }
}
