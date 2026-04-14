/**
 * CRUD de tenants e membros (convites, roles).
 * @module shared/presentation/tenants
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { AdminRoleGuard } from '@/shared/infrastructure/auth/admin-role.guard';
import { CurrentUser } from '@/shared/infrastructure/auth/current-user.decorator';
import {
    TenantContext,
    type TenantContextPayload,
} from '@/shared/infrastructure/auth/tenant-context.decorator';
import { ZodValidationPipe } from '@/shared/presentation/common/pipes/zod-validation.pipe';
import { TenantsService } from '@/shared/application/tenants/tenants.service';
import { MembershipsService } from '@/shared/application/tenants/memberships.service';
import {
    CreateTenantDto,
    createTenantSchema,
} from '@/shared/presentation/tenants/dto/create-tenant.dto';
import { UpdateTenantDto } from '@/shared/presentation/tenants/dto/update-tenant.dto';
import { InviteMemberDto } from '@/shared/presentation/tenants/dto/invite-member.dto';
import { UpdateMemberRoleDto } from '@/shared/presentation/tenants/dto/update-member-role.dto';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

@Controller('tenants')
@UseGuards(FirebaseAuthGuard)
export class TenantsController {
    constructor(
        private readonly tenants: TenantsService,
        private readonly memberships: MembershipsService,
        private readonly prisma: PrismaService,
    ) {}

    /** Lista todos os tenants — restrito a usuários de plataforma interna. */
    @Get()
    @UseGuards(PlatformAccessGuard)
    async listAll() {
        return this.prisma.tenant.findMany({
            orderBy: { name: 'asc' },
            select: { id: true, name: true, slug: true },
        });
    }

    @Post()
    create(
        @CurrentUser() user: { userId: string },
        @Body(new ZodValidationPipe(createTenantSchema)) body: CreateTenantDto,
    ) {
        return this.tenants.create(user.userId, body.name, body.slug);
    }

    @Get(':id')
    @UseGuards(TenantIsolationGuard)
    findOne(@Param('id') id: string) {
        return this.tenants.findById(id);
    }

    @Patch(':id')
    @UseGuards(TenantIsolationGuard)
    update(
        @Param('id') id: string,
        @TenantContext() ctx: { userId: string },
        @Body() body: UpdateTenantDto,
    ) {
        return this.tenants.update(id, ctx.userId, body);
    }

    @Delete(':id')
    @UseGuards(TenantIsolationGuard)
    delete(@Param('id') id: string, @TenantContext() ctx: { userId: string }) {
        return this.tenants.delete(id, ctx.userId);
    }

    @Get(':id/members')
    @UseGuards(TenantIsolationGuard)
    listMembers(@Param('id') id: string) {
        return this.memberships.list(id);
    }

    @Post(':id/members')
    @UseGuards(TenantIsolationGuard, AdminRoleGuard)
    inviteMember(
        @Param('id') id: string,
        @TenantContext() _ctx: TenantContextPayload,
        @Body() body: InviteMemberDto,
    ) {
        return this.memberships.invite(id, body.email, body.role);
    }

    @Patch(':id/members/:userId')
    @UseGuards(TenantIsolationGuard, AdminRoleGuard)
    updateMemberRole(
        @Param('id') id: string,
        @Param('userId') userId: string,
        @TenantContext() _ctx: TenantContextPayload,
        @Body() body: UpdateMemberRoleDto,
    ) {
        return this.memberships.updateRole(id, userId, body.role);
    }

    @Delete(':id/members/:userId')
    @UseGuards(TenantIsolationGuard, AdminRoleGuard)
    removeMember(
        @Param('id') id: string,
        @Param('userId') userId: string,
        @TenantContext() _ctx: TenantContextPayload,
    ) {
        return this.memberships.remove(id, userId);
    }
}
