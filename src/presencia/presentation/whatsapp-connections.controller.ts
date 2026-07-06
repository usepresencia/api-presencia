import {
    BadRequestException,
    Body,
    Controller,
    Delete,
    ForbiddenException,
    Get,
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
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';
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
    constructor(private readonly connectionsService: WhatsAppConnectionsService) {}

    @Get()
    async list(@TenantContext() ctx: { tenantId: string }) {
        const connections = await this.connectionsService.list(ctx.tenantId);
        return { connections };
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
            return this.mapConnectionResponse(connection);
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
        return this.mapConnectionResponse(connection);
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
        return this.mapConnectionResponse(connection);
    }

    /** Re-consulta o health_status na Meta e atualiza o cache de blockers. */
    @Post(':id/refresh')
    async refresh(@TenantContext() ctx: { tenantId: string }, @Param('id') id: string) {
        const connection = await this.connectionsService.refresh(ctx.tenantId, id);
        return this.mapConnectionResponse(connection);
    }

    @Patch(':id')
    async update(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
        @Body() body: UpdateWhatsAppConnectionBodyDto,
    ) {
        const connection = await this.connectionsService.update(ctx.tenantId, id, {
            displayName: body.displayName,
            isDefault: body.isDefault,
        });
        return this.mapConnectionResponse(connection);
    }

    @Delete(':id')
    async delete(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
    ): Promise<void> {
        await this.connectionsService.delete(ctx.tenantId, id);
    }

    private mapConnectionResponse(connection: WhatsAppConnectionEntity) {
        return {
            id: connection.id,
            connectionType: connection.connectionType,
            detectedMode: connection.detectedMode,
            phoneNumberMasked: connection.phoneNumberMasked,
            displayName: connection.displayName,
            isDefault: connection.isDefault,
            status: connection.status,
            wabaId: connection.whatsAppBusinessAccountId,
            canReceive: connection.canReceive,
            canSendBusinessInitiated: connection.canSendBusinessInitiated,
            blockers: connection.healthBlockers ?? [],
            lastHealthCheckAt: connection.lastHealthCheckAt,
        };
    }
}
