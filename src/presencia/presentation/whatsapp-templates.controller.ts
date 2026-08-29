import {
    Controller,
    Get,
    Post,
    Delete,
    Param,
    Body,
    UseGuards,
    UseInterceptors,
    UploadedFile,
    NotFoundException,
    BadRequestException,
    HttpCode,
    HttpStatus,
    Inject,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { Type } from 'class-transformer';
import {
    IsArray,
    IsIn,
    IsNotEmpty,
    IsOptional,
    IsString,
    IsUrl,
    Matches,
    MaxLength,
    ValidateNested,
} from 'class-validator';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { TenantContext } from '@/shared/infrastructure/auth/tenant-context.decorator';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { MetaWhatsAppClient } from '../infrastructure/channels/whatsapp/meta-whatsapp.client';
import { flattenTemplateComponents } from '../application/whatsapp-template.mapper';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { TemplateButtonType, TemplateHeaderFormat } from '../domain/whatsapp-template.types';

const META_TEMPLATE_CATEGORIES = ['MARKETING', 'UTILITY', 'AUTHENTICATION'] as const;
const META_HEADER_FORMATS = ['TEXT', 'IMAGE', 'VIDEO', 'DOCUMENT'] as const;
const META_BUTTON_TYPES = ['QUICK_REPLY', 'URL', 'PHONE_NUMBER', 'COPY_CODE'] as const;

const MEDIA_LIMITS: Record<string, { mimetypes: string[]; maxBytes: number }> = {
    IMAGE: { mimetypes: ['image/jpeg', 'image/png'], maxBytes: 5 * 1024 * 1024 },
    VIDEO: { mimetypes: ['video/mp4'], maxBytes: 16 * 1024 * 1024 },
    DOCUMENT: { mimetypes: ['application/pdf'], maxBytes: 100 * 1024 * 1024 },
};

class TemplateHeaderDto {
    @IsIn(META_HEADER_FORMATS)
    format!: TemplateHeaderFormat;

    @IsOptional()
    @IsString()
    @MaxLength(60, { message: 'texto do header não pode exceder 60 caracteres' })
    text?: string;

    @IsOptional()
    @IsString()
    mediaHandle?: string;
}

class TemplateButtonDto {
    @IsIn(META_BUTTON_TYPES)
    type!: TemplateButtonType;

    @IsString()
    @MaxLength(25, { message: 'texto do botão não pode exceder 25 caracteres' })
    text!: string;

    @IsOptional()
    @IsUrl()
    @MaxLength(2000)
    url?: string;

    @IsOptional()
    @Matches(/^\+?\d{1,20}$/, { message: 'phoneNumber inválido' })
    phoneNumber?: string;
}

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

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    bodyExamples?: string[];

    @IsOptional()
    @ValidateNested()
    @Type(() => TemplateHeaderDto)
    header?: TemplateHeaderDto;

    @IsOptional()
    @IsString()
    @MaxLength(60, { message: 'footerText não pode exceder 60 caracteres' })
    footerText?: string;

    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => TemplateButtonDto)
    buttons?: TemplateButtonDto[];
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
            return rows.map(r => this.toSandboxTemplateResponse(r));
        }

        const resolved = await this.resolveWabaAndToken(ctx.tenantId);
        if (!resolved) return [];

        const templates = await this.metaClient.getMessageTemplates(
            resolved.wabaId,
            resolved.token,
        );
        return Promise.all(
            (templates ?? []).map(async t => {
                const statusChangedAt = await this.resolveStatusChangedAt(
                    resolved.wabaId,
                    t.name,
                    t.language,
                    t.status,
                );
                return {
                    id: t.name,
                    name: t.name,
                    language: t.language,
                    category: t.category,
                    status: t.status,
                    ...flattenTemplateComponents(t.components),
                    updatedAt: statusChangedAt.toISOString(),
                };
            }),
        );
    }

    @Post('media')
    @UseInterceptors(FileInterceptor('file'))
    async uploadMedia(
        @TenantContext() ctx: { tenantId: string; isSandbox: boolean },
        @UploadedFile() file: Express.Multer.File,
    ): Promise<{ handle: string }> {
        if (!file) throw new BadRequestException('Nenhum arquivo enviado.');

        const formatEntry = Object.entries(MEDIA_LIMITS).find(([, limit]) =>
            limit.mimetypes.includes(file.mimetype),
        );
        if (!formatEntry) {
            throw new BadRequestException(`Tipo de arquivo não suportado: ${file.mimetype}`);
        }
        const [, limit] = formatEntry;
        if (file.size > limit.maxBytes) {
            throw new BadRequestException(
                `Arquivo excede o limite de ${(limit.maxBytes / (1024 * 1024)).toFixed(0)}MB.`,
            );
        }

        if (ctx.isSandbox) {
            return { handle: `sandbox-media-${Date.now()}` };
        }

        const resolved = await this.resolveWabaAndToken(ctx.tenantId);
        if (!resolved) {
            throw new BadRequestException('Conecte um número WhatsApp antes de enviar mídia.');
        }
        const appId = this.config.get<string>('META_APP_ID');
        if (!appId) {
            throw new BadRequestException('META_APP_ID não configurado.');
        }
        const sessionId = await this.metaClient.createUploadSession(
            appId,
            resolved.token,
            file.originalname,
            file.size,
            file.mimetype,
        );
        if (!sessionId) {
            throw new BadRequestException('Falha ao abrir sessão de upload na Meta.');
        }
        const handle = await this.metaClient.uploadTemplateMedia(
            sessionId,
            resolved.token,
            file.buffer,
            file.mimetype,
        );
        if (!handle) {
            throw new BadRequestException('Falha ao enviar mídia para a Meta.');
        }
        return { handle };
    }

    @Post()
    async createTemplate(
        @TenantContext() ctx: { tenantId: string; isSandbox: boolean },
        @Body() body: CreateWhatsAppTemplateDto,
    ) {
        if (body.buttons?.length) {
            if (body.buttons.length > 10) {
                throw new BadRequestException('No máximo 10 botões no total.');
            }
            const countByType = (t: string) => body.buttons!.filter(b => b.type === t).length;
            if (countByType('URL') > 2)
                throw new BadRequestException('No máximo 2 botões do tipo URL.');
            if (countByType('PHONE_NUMBER') > 1)
                throw new BadRequestException('No máximo 1 botão do tipo telefone.');
            if (countByType('COPY_CODE') > 1)
                throw new BadRequestException('No máximo 1 botão de copiar código.');
        }

        if (ctx.isSandbox) {
            const row = await this.prisma.whatsAppTemplate.create({
                data: {
                    name: body.name,
                    language: body.language,
                    wabaId: body.waba_id,
                    category: body.category ?? null,
                    ...this.buildFlatFromInput(body),
                    buttons: (body.buttons ?? []).map(b => ({ ...b })),
                },
            });
            return this.toSandboxTemplateResponse(row);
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
                bodyExamples: body.bodyExamples,
                header: body.header,
                footerText: body.footerText,
                buttons: body.buttons,
            },
        );
        if (!result.ok) {
            throw new BadRequestException(result.errorUserMsg ?? result.errorMessage);
        }
        const statusChangedAt = await this.resolveStatusChangedAt(
            resolved.wabaId,
            body.name,
            body.language,
            result.status,
        );
        return {
            id: result.id,
            name: body.name,
            language: body.language,
            category: result.category,
            ...this.buildFlatFromInput(body),
            status: result.status,
            updatedAt: statusChangedAt.toISOString(),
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

    /**
     * Devolve quando o status de um template real mudou pela última vez que
     * consultamos, gravando/atualizando o log na primeira vez que percebemos
     * a mudança (a Meta não expõe esse timestamp diretamente).
     */
    private async resolveStatusChangedAt(
        wabaId: string,
        name: string,
        language: string,
        status: string,
    ): Promise<Date> {
        const existing = await this.prisma.whatsAppTemplateStatusLog.findUnique({
            where: { wabaId_name_language: { wabaId, name, language } },
        });
        if (!existing) {
            const created = await this.prisma.whatsAppTemplateStatusLog.create({
                data: { wabaId, name, language, status },
            });
            return created.statusChangedAt;
        }
        if (existing.status !== status) {
            const updated = await this.prisma.whatsAppTemplateStatusLog.update({
                where: { id: existing.id },
                data: { status, statusChangedAt: new Date() },
            });
            return updated.statusChangedAt;
        }
        return existing.statusChangedAt;
    }

    /** Campos de header/footer/botões a partir do body da request — mesmo shape usado pra gravar (sandbox) e pra ecoar na resposta (sandbox e real). */
    private buildFlatFromInput(body: {
        bodyText?: string;
        header?: TemplateHeaderDto;
        footerText?: string;
        buttons?: TemplateButtonDto[];
    }) {
        return {
            bodyText: body.bodyText ?? null,
            headerFormat: body.header?.format ?? null,
            headerText: body.header?.format === 'TEXT' ? (body.header.text ?? null) : null,
            headerMediaHandle: body.header?.mediaHandle ?? null,
            footerText: body.footerText ?? null,
            buttons: body.buttons ?? [],
        };
    }

    /** Monta a resposta de um template sandbox a partir da linha do Prisma. */
    private toSandboxTemplateResponse(row: {
        id: string;
        name: string;
        language: string;
        wabaId: string;
        category: string | null;
        bodyText: string | null;
        headerFormat: string | null;
        headerText: string | null;
        headerMediaHandle: string | null;
        footerText: string | null;
        buttons: unknown;
        createdAt: Date;
        updatedAt: Date;
    }) {
        return {
            id: row.id,
            name: row.name,
            language: row.language,
            wabaId: row.wabaId,
            category: row.category,
            bodyText: row.bodyText,
            headerFormat: row.headerFormat,
            headerText: row.headerText,
            headerMediaHandle: row.headerMediaHandle,
            footerText: row.footerText,
            buttons: (row.buttons as unknown as { type: string; text: string }[] | null) ?? [],
            createdAt: row.createdAt.toISOString(),
            updatedAt: row.updatedAt.toISOString(),
        };
    }
}
