import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { ProfessionalGuard } from '@/shared/infrastructure/auth/professional.guard';
import { TenantContext } from '@/shared/infrastructure/auth/tenant-context.decorator';
import { WhatsAppConnectionsService } from '../application/whatsapp-connections.service';
import {
    CreateWhatsAppConnectionBodyDto,
    UpdateWhatsAppConnectionBodyDto,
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

    @Post()
    async create(
        @TenantContext() ctx: { tenantId: string },
        @Body() body: CreateWhatsAppConnectionBodyDto,
    ) {
        const connection = await this.connectionsService.createFromEmbeddedSignup(ctx.tenantId, {
            code: body.code,
            waba_id: body.waba_id,
            phone_number_id: body.phone_number_id,
            connection_type: body.connection_type,
        });
        return {
            id: connection.id,
            connectionType: connection.connectionType,
            phoneNumberMasked: connection.phoneNumberMasked,
            displayName: connection.displayName,
            isDefault: connection.isDefault,
            status: connection.status,
        };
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
        return {
            id: connection.id,
            connectionType: connection.connectionType,
            phoneNumberMasked: connection.phoneNumberMasked,
            displayName: connection.displayName,
            isDefault: connection.isDefault,
            status: connection.status,
        };
    }

    @Delete(':id')
    async delete(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
    ): Promise<void> {
        await this.connectionsService.delete(ctx.tenantId, id);
    }
}
