/**
 * Rotas de plataforma (suporte): listagem de tenants para usuários de suporte/plataforma.
 * @module platform/presentation
 * @author Agendaflow <@agendaflow.com.br>
 */
import {
    Controller,
    Get,
    Post,
    Delete,
    Param,
    Body,
    UseGuards,
    BadRequestException,
    NotFoundException,
    HttpCode,
    HttpStatus,
} from '@nestjs/common';
import { IsIn, IsNotEmpty, IsString } from 'class-validator';
import { PlatformRole } from '@prisma/client';
import type { UserRecord } from 'firebase-admin/auth';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { PlatformAdminGuard } from '@/shared/infrastructure/auth/platform-admin.guard';
import { CurrentUser } from '@/shared/infrastructure/auth/current-user.decorator';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { firebaseAuth } from '@/shared/infrastructure/auth/firebase.config';
import { MembershipsService } from '@/shared/application/tenants/memberships.service';

export interface TenantListItemDto {
    id: string;
    name: string;
    slug: string | null;
    isActive: boolean;
    isSandbox: boolean;
}

class GrantPlatformRoleDto {
    @IsString()
    @IsNotEmpty()
    @IsIn(Object.values(PlatformRole))
    role!: PlatformRole;
}

@Controller('platform')
@UseGuards(FirebaseAuthGuard, PlatformAccessGuard)
export class PlatformController {
    constructor(
        private readonly prisma: PrismaService,
        private readonly memberships: MembershipsService,
    ) {}

    @Get('tenants')
    async listTenants(): Promise<TenantListItemDto[]> {
        const tenants = await this.prisma.tenant.findMany({
            orderBy: { name: 'asc' },
            select: { id: true, name: true, slug: true, isSandbox: true },
        });
        return tenants.map(t => ({
            id: t.id,
            name: t.name || (t.isSandbox ? 'Sandbox' : 'Sem Nome'),
            slug: t.slug || (t.isSandbox ? 'sandbox' : null),
            isActive: true,
            isSandbox: t.isSandbox,
        }));
    }

    /**
     * Lista os tenants (memberships ativas) de um usuário pelo Firebase UID.
     * Consumido pelo ui-admin para suporte: shape compatível com ClientTenant.
     */
    @Get('users/:uid/tenants')
    async getUserTenants(@Param('uid') uid: string) {
        const user = await this.prisma.user.findUnique({ where: { firebaseUid: uid } });
        if (!user) {
            throw new NotFoundException(`Usuário ${uid} não encontrado`);
        }

        const memberships = await this.prisma.membership.findMany({
            where: { userId: user.id, isActive: true },
            include: { tenant: true },
        });

        return memberships.map(m => ({
            tenantId: m.tenantId,
            tenantName: m.tenant.name || (m.tenant.isSandbox ? 'Sandbox' : 'Sem Nome'),
            tenantSlug: m.tenant.slug || (m.tenant.isSandbox ? 'sandbox' : null),
            role: m.role,
            isActive: m.isActive,
            isSandbox: m.tenant.isSandbox,
            joinedAt: m.joinedAt,
        }));
    }

    /**
     * Concede um PlatformRole a um usuário Firebase.
     * Seta a custom claim no Firebase Auth e upsert em PlatformAccess.
     */
    @Post('users/:uid/role')
    @UseGuards(PlatformAdminGuard)
    async grantRole(
        @Param('uid') uid: string,
        @Body() body: GrantPlatformRoleDto,
        @CurrentUser() admin: { userId: string },
    ) {
        const firebaseUser = await this.fetchFirebaseUser(uid);

        const existing = (firebaseUser.customClaims ?? {}) as Record<string, unknown>;
        await firebaseAuth().setCustomUserClaims(uid, { ...existing, platformRole: body.role });

        const dbUser = await this.prisma.user.findUnique({ where: { firebaseUid: uid } });

        if (dbUser) {
            await this.prisma.platformAccess.upsert({
                where: { userId: dbUser.id },
                create: { userId: dbUser.id, role: body.role, grantedByUserId: admin.userId },
                update: { role: body.role, grantedByUserId: admin.userId },
            });
            // Garante membership SUPPORT em todos os tenants para o usuário de plataforma
            await this.memberships.syncSupportForUser(dbUser.id);
        }

        return { uid, email: firebaseUser.email, role: body.role };
    }

    /**
     * Revoga o PlatformRole de um usuário.
     * Remove a claim do Firebase Auth e deleta o PlatformAccess do Postgres.
     */
    @Delete('users/:uid/role')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(PlatformAdminGuard)
    async revokeRole(@Param('uid') uid: string) {
        const firebaseUser = await this.fetchFirebaseUser(uid);

        if (!firebaseUser.customClaims?.['platformRole']) {
            throw new BadRequestException('Usuário não possui platformRole');
        }

        const remaining = { ...(firebaseUser.customClaims as Record<string, unknown>) };
        delete remaining['platformRole'];
        await firebaseAuth().setCustomUserClaims(uid, remaining);

        const dbUser = await this.prisma.user.findUnique({ where: { firebaseUid: uid } });
        if (dbUser) {
            await this.prisma.platformAccess.deleteMany({ where: { userId: dbUser.id } });
            // Remove memberships SUPPORT criadas automaticamente (preserva outros roles)
            await this.memberships.removeSupportForUser(dbUser.id);
        }
    }

    private async fetchFirebaseUser(uid: string): Promise<UserRecord> {
        try {
            return await firebaseAuth().getUser(uid);
        } catch {
            throw new NotFoundException(`Usuário Firebase ${uid} não encontrado`);
        }
    }
}
