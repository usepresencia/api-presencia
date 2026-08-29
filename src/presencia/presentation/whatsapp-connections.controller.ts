import {
    BadRequestException,
    Body,
    Controller,
    Delete,
    ForbiddenException,
    Get,
    NotFoundException,
    Param,
    Patch,
    Post,
    Req,
    UseGuards,
} from '@nestjs/common';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { ProfessionalGuard } from '@/shared/infrastructure/auth/professional.guard';
import { TenantContext } from '@/shared/infrastructure/auth/tenant-context.decorator';
import { WhatsAppConnectionsService } from '../application/whatsapp-connections.service';
import { WhatsAppDashboardStatsService } from '../application/whatsapp-dashboard-stats.service';
import { WhatsAppEvolutionActivationService } from '../application/whatsapp-evolution-activation.service';
import type { SessionUser } from '@/shared/infrastructure/auth/auth-user.types';
import {
    CreateWhatsAppConnectionBodyDto,
    UpdateWhatsAppConnectionBodyDto,
    RequestPlatformOTPBodyDto,
    VerifyPlatformOTPBodyDto,
} from './dto/whatsapp-connections.dto';

@Controller('whatsapp/connections')
@UseGuards(FirebaseAuthGuard, TenantIsolationGuard, TenantEntitlementGuard, ProfessionalGuard)
export class WhatsappConnectionsController {
    constructor(
        private readonly connectionsService: WhatsAppConnectionsService,
        private readonly dashboardStatsService: WhatsAppDashboardStatsService,
        private readonly evolutionActivation: WhatsAppEvolutionActivationService,
    ) {}

    @Get()
    async list(@TenantContext() ctx: { tenantId: string }) {
        const connections = await this.connectionsService.list(ctx.tenantId);
        return { connections };
    }

    @Get('dashboard-stats')
    async dashboardStats(@TenantContext() ctx: { tenantId: string }) {
        return this.dashboardStatsService.getStats(ctx.tenantId);
    }

    /** Registra uma conexão WhatsApp. COEX requer `code` OAuth; platform_exclusive requer acesso de plataforma e sandbox. */
    @Post()
    async create(
        @TenantContext() ctx: { tenantId: string; isSandbox: boolean },
        @Body() body: CreateWhatsAppConnectionBodyDto,
        @Req() req: Request,
    ) {
        if (body.connection_type === 'platform_exclusive') {
            const user = (req as unknown as { user: SessionUser }).user;
            if (!user?.isPlatformUser) {
                throw new ForbiddenException(
                    'Apenas usuários de plataforma podem criar conexões platform_exclusive',
                );
            }
            if (!ctx.isSandbox) {
                throw new BadRequestException(
                    'Conexões platform_exclusive diretas são exclusivas do sandbox. Para tenant real, use o fluxo OTP: /platform/request-code',
                );
            }
            const connection = await this.connectionsService.createPlatformExclusiveConnection(
                ctx.tenantId,
                {
                    phone_number_id: body.phone_number_id,
                    waba_id: body.waba_id,
                    display_name: body.display_name,
                },
            );
            return this.enriched(ctx.tenantId, connection.id);
        }

        if (!body.code) {
            throw new BadRequestException('code é obrigatório para conexões COEX');
        }
        const connection = await this.connectionsService.createCoexConnection(ctx.tenantId, {
            code: body.code,
            waba_id: body.waba_id,
            phone_number_id: body.phone_number_id,
            connection_type: body.connection_type,
            display_name: body.display_name,
        });
        return this.enriched(ctx.tenantId, connection.id);
    }

    /** Inicia uma conexão via Evolution API (QR Code não-oficial): cria a instância e devolve o QR. */
    @Post('evolution/start')
    async startEvolution(@TenantContext() ctx: { tenantId: string }) {
        return this.evolutionActivation.start(ctx.tenantId);
    }

    /** Gera um QR Code novo para uma conexão Evolution existente (o anterior expirou). */
    @Post(':id/evolution/qrcode')
    async regenerateEvolutionQrCode(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
    ) {
        return this.evolutionActivation.regenerateQrCode(ctx.tenantId, id);
    }

    /** Portfólio Centralizado: Passo 1 (Solicitar OTP) */
    @Post('platform/request-code')
    async requestCode(
        @TenantContext() ctx: { tenantId: string },
        @Body() body: RequestPlatformOTPBodyDto,
    ) {
        await this.connectionsService.requestPlatformOTP(ctx.tenantId, body);
        return { success: true, message: 'OTP solicitado com sucesso' };
    }

    /** Portfólio Centralizado: Passo 2 (Verificar OTP e Ativar) */
    @Post('platform/verify')
    async verify(
        @TenantContext() ctx: { tenantId: string },
        @Body() body: VerifyPlatformOTPBodyDto,
    ) {
        const connection = await this.connectionsService.verifyPlatformOTP(ctx.tenantId, body);
        return this.enriched(ctx.tenantId, connection.id);
    }

    /** Re-consulta o health_status na Meta e atualiza o cache de blockers. */
    @Post(':id/refresh')
    async refresh(@TenantContext() ctx: { tenantId: string }, @Param('id') id: string) {
        await this.connectionsService.refresh(ctx.tenantId, id);
        return this.enriched(ctx.tenantId, id);
    }

    @Patch(':id')
    async update(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
        @Body() body: UpdateWhatsAppConnectionBodyDto,
    ) {
        await this.connectionsService.update(ctx.tenantId, id, {
            displayName: body.displayName,
            isDefault: body.isDefault,
        });
        return this.enriched(ctx.tenantId, id);
    }

    @Delete(':id')
    async delete(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
    ): Promise<void> {
        await this.connectionsService.delete(ctx.tenantId, id);
    }

    /**
     * Devolve o item já enriquecido (quality rating, verificação, limite de
     * mensagens, tendências) que `list()` monta — reaproveitado aqui em vez de
     * duplicar a lógica de enriquecimento pra cada endpoint que muda uma conexão.
     */
    private async enriched(tenantId: string, connectionId: string) {
        const list = await this.connectionsService.list(tenantId);
        const item = list.find(c => c.id === connectionId);
        if (!item) throw new NotFoundException('WhatsApp connection not found');
        return item;
    }
}
