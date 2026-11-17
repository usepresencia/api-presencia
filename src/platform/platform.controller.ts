/**
 * Rotas de plataforma: clientes (tenants), usuários e papéis internos.
 * @module platform/presentation
 * @author Presencia <@presencia.com.br>
 */
import {
    Controller,
    Get,
    Post,
    Patch,
    Delete,
    Param,
    Body,
    UseGuards,
    BadRequestException,
    NotFoundException,
    HttpCode,
    HttpStatus,
    Logger,
    Query,
} from '@nestjs/common';
import {
    IsBoolean,
    IsEmail,
    IsIn,
    IsInt,
    Max,
    Min,
    IsNotEmpty,
    IsOptional,
    IsString,
    Matches,
    MaxLength,
    ValidateIf,
    ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PlatformRole, PlanCode, MembershipRole } from '@prisma/client';
import type { UserRecord } from 'firebase-admin/auth';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import {
    PlatformRoles,
    PlatformStaffGuard,
} from '@/shared/infrastructure/auth/platform-staff.guard';
import { PlatformAdminGuard } from '@/shared/infrastructure/auth/platform-admin.guard';
import { CurrentUser } from '@/shared/infrastructure/auth/current-user.decorator';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { firebaseAuth } from '@/shared/infrastructure/auth/firebase.config';
import { MembershipsService } from '@/shared/application/tenants/memberships.service';
import {
    ProvisionTenantService,
    type ProvisionTenantResult,
} from './application/provision-tenant.service';
import { findFirebaseAccountByEmail } from './application/firebase-accounts';
import { UpdateTenantService } from './application/update-tenant.service';
import {
    ASSIGNABLE_ROLES,
    PlatformMembersService,
    type AssignableRole,
    type PlatformMemberDto,
    type MemberRole,
} from './application/platform-members.service';
import { KONTAL_ROLES } from './application/kontal-provisioning.client';
import { CodedHttpException, ErrorCode } from '@/shared/domain/errors/error-codes';
import {
    FirestoreService,
    type FirestoreWorkspace,
} from '@/shared/infrastructure/firestore/firestore.service';

export interface TenantListItemDto {
    id: string;
    name: string;
    slug: string | null;
    isSandbox: boolean;
    status: 'active' | 'inactive' | 'pending_activation';
    owner: { firebaseUid: string; name: string; email: string; phone: string | null } | null;
    plan: PlanCode | null;
    createdAt: string;
    firestoreWorkspaceId: string | null;
    memberCount: number;
}

export interface TenantMemberDto {
    userId: string;
    name: string;
    email: string;
    phone: string | null;
    role: Exclude<MembershipRole, 'SUPPORT'>;
    joinedAt: string | null;
}

class GrantPlatformRoleDto {
    @IsString()
    @IsNotEmpty()
    @IsIn(Object.values(PlatformRole))
    role!: PlatformRole;
}

class SetTenantEntitlementDto {
    @IsBoolean()
    isActive!: boolean;
}

class ProvisionTenantDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(120)
    businessName!: string;

    @IsString()
    @IsNotEmpty()
    @MaxLength(120)
    ownerName!: string;

    @IsEmail()
    email!: string;

    @IsOptional()
    @Matches(/^\+[1-9]\d{7,14}$/, { message: 'phone deve estar no formato E.164' })
    phone?: string;

    @IsIn(Object.values(PlanCode))
    plan!: PlanCode;

    // CNPJ da empresa, obrigatório só no plano Kontal (que cria a empresa no Kontal).
    @ValidateIf((dto: ProvisionTenantDto) => dto.plan === 'kontal')
    @IsString()
    @Matches(/^(\d{14}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})$/, { message: 'cnpj inválido' })
    cnpj?: string;
}

class UpdateOwnerDto {
    @IsOptional()
    @IsString()
    @IsNotEmpty()
    @MaxLength(120)
    name?: string;

    @IsOptional()
    @IsEmail()
    email?: string;

    // null remove o telefone; ausente mantém.
    @IsOptional()
    @Matches(/^\+[1-9]\d{7,14}$/, { message: 'phone deve estar no formato E.164' })
    phone?: string | null;

    // Confirma a troca de responsável quando o e-mail já pertence a outra conta.
    @IsOptional()
    @IsBoolean()
    transfer?: boolean;
}

class LookupAccountQueryDto {
    @IsEmail()
    email!: string;
}

class UpdateTenantDto {
    @IsOptional()
    @IsString()
    @IsNotEmpty()
    @MaxLength(120)
    businessName?: string;

    @IsOptional()
    @IsIn(Object.values(PlanCode))
    plan?: PlanCode;

    @IsOptional()
    @ValidateNested()
    @Type(() => UpdateOwnerDto)
    owner?: UpdateOwnerDto;
}

class ListMembersQueryDto {
    @IsOptional()
    @IsString()
    tenantId?: string;

    @IsOptional()
    @IsIn(ASSIGNABLE_ROLES)
    role?: AssignableRole;

    @IsOptional()
    @IsString()
    @MaxLength(100)
    q?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    pageSize?: number;
}

class AddMemberDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(120)
    name!: string;

    @IsEmail()
    email!: string;

    @IsIn([...ASSIGNABLE_ROLES, ...KONTAL_ROLES])
    role!: MemberRole;
}

class ChangeMemberRoleDto {
    @IsIn(ASSIGNABLE_ROLES)
    role!: AssignableRole;
}

@Controller('platform')
@UseGuards(FirebaseAuthGuard, PlatformStaffGuard)
export class PlatformController {
    private readonly logger = new Logger(PlatformController.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly memberships: MembershipsService,
        private readonly firestore: FirestoreService,
        private readonly provisioner: ProvisionTenantService,
        private readonly members: PlatformMembersService,
        private readonly updater: UpdateTenantService,
    ) {}

    @PlatformRoles('INTERNAL_ADMIN', 'INTERNAL_SUPPORT', 'INTERNAL_BILLING')
    @Get('tenants')
    async listTenants(): Promise<TenantListItemDto[]> {
        const tenants = await this.prisma.tenant.findMany({
            orderBy: { createdAt: 'desc' },
            include: {
                owner: true,
                entitlement: true,
                _count: {
                    select: {
                        memberships: {
                            where: { isActive: true, role: { in: [...ASSIGNABLE_ROLES] } },
                        },
                    },
                },
            },
        });

        const activeItems: TenantListItemDto[] = tenants.map(t => ({
            id: t.id,
            name: t.name || (t.isSandbox ? 'Sandbox' : 'Sem Nome'),
            slug: t.slug || (t.isSandbox ? 'sandbox' : null),
            isSandbox: t.isSandbox,
            status: t.entitlement ? (t.entitlement.isActive ? 'active' : 'inactive') : 'inactive',
            owner: {
                firebaseUid: t.owner.firebaseUid,
                name: t.owner.name,
                email: t.owner.email,
                phone: t.owner.phone,
            },
            plan: t.entitlement?.plan ?? null,
            createdAt: t.createdAt.toISOString(),
            firestoreWorkspaceId: t.firestoreWorkspaceId,
            memberCount: t._count?.memberships ?? 0,
        }));

        const knownWorkspaceIds = new Set(
            tenants.map(t => t.firestoreWorkspaceId).filter((id): id is string => id !== null),
        );

        const pendingItems = await this.listPendingWorkspaces(knownWorkspaceIds);

        return [...activeItems, ...pendingItems].sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt),
        );
    }

    /**
     * De quem é a conta de um e-mail. O modal de edição usa para avisar que, ao salvar, o
     * cliente passa para essa conta. Só nome e e-mail: o uid da conta não sai da API.
     */
    @Get('accounts/lookup')
    async lookupAccount(
        @Query() query: LookupAccountQueryDto,
    ): Promise<{ exists: boolean; name?: string; email?: string }> {
        const account = await findFirebaseAccountByEmail(query.email);
        return account
            ? { exists: true, name: account.name, email: account.email }
            : { exists: false };
    }

    /** Edita nome do negócio, plano e dados do responsável (Admin e Suporte). */
    @Patch('tenants/:id')
    updateTenant(@Param('id') id: string, @Body() body: UpdateTenantDto) {
        return this.updater.update(id, body);
    }

    /** Cria o cliente na hora: conta do responsável, workspace e tenant. */
    @Post('tenants')
    @UseGuards(PlatformAdminGuard)
    provisionTenant(@Body() body: ProvisionTenantDto): Promise<ProvisionTenantResult> {
        return this.provisioner.provision(body);
    }

    private async listPendingWorkspaces(
        knownWorkspaceIds: Set<string>,
    ): Promise<TenantListItemDto[]> {
        let workspaces: Array<{ id: string } & FirestoreWorkspace>;
        try {
            workspaces = await this.firestore.listWorkspaces();
        } catch (err) {
            this.logger.error(`Falha ao listar workspaces do Firestore: ${String(err)}`);
            return [];
        }

        const pending = workspaces.filter(w => !knownWorkspaceIds.has(w.id));

        return Promise.all(
            pending.map(
                async (w): Promise<TenantListItemDto> => ({
                    id: w.id,
                    name: w.onboarding?.businessName ?? 'Sem Nome',
                    slug: null,
                    isSandbox: false,
                    status: 'pending_activation',
                    owner: await this.fetchWorkspaceOwner(w.ownerId),
                    plan: w.planId as PlanCode,
                    createdAt:
                        typeof w.createdAt === 'string' ? w.createdAt : new Date(0).toISOString(),
                    firestoreWorkspaceId: w.id,
                    memberCount: 0,
                }),
            ),
        );
    }

    private async fetchWorkspaceOwner(uid: string): Promise<TenantListItemDto['owner']> {
        try {
            const user = await firebaseAuth().getUser(uid);
            return {
                firebaseUid: uid,
                name: user.displayName ?? user.email ?? uid,
                email: user.email ?? '',
                phone: user.phoneNumber ?? null,
            };
        } catch {
            return null;
        }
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

    @Patch('tenants/:id/entitlement')
    @UseGuards(PlatformAdminGuard)
    async setTenantEntitlement(
        @Param('id') id: string,
        @Body() body: SetTenantEntitlementDto,
    ): Promise<{ id: string; isActive: boolean }> {
        const entitlement = await this.prisma.entitlement.findUnique({ where: { tenantId: id } });
        if (!entitlement) {
            throw new NotFoundException(`Tenant ${id} não possui entitlement`);
        }

        const updated = await this.prisma.entitlement.update({
            where: { tenantId: id },
            data: { isActive: body.isActive },
        });

        return { id: updated.tenantId, isActive: updated.isActive };
    }

    @Get('tenants/:id/members')
    async getTenantMembers(@Param('id') id: string): Promise<TenantMemberDto[]> {
        const tenant = await this.prisma.tenant.findUnique({ where: { id } });
        if (!tenant) {
            throw new NotFoundException(`Tenant ${id} não encontrado`);
        }

        const memberships = await this.prisma.membership.findMany({
            where: { tenantId: id, isActive: true, role: { not: 'SUPPORT' } },
            include: { user: true },
        });

        return memberships.map(m => ({
            userId: m.user.id,
            name: m.user.name,
            email: m.user.email,
            phone: m.user.phone,
            role: m.role as Exclude<MembershipRole, 'SUPPORT'>,
            joinedAt: m.joinedAt ? m.joinedAt.toISOString() : null,
        }));
    }

    /** Usuários de todos os clientes (sem a equipe interna), com filtros e paginação. */
    @Get('members')
    listMembers(@Query() query: ListMembersQueryDto) {
        return this.members.list(query);
    }

    /** Adiciona uma pessoa ao cliente; cria a conta quando o e-mail não tem uma. */
    @Post('tenants/:id/members')
    addMember(@Param('id') id: string, @Body() body: AddMemberDto) {
        return this.members.add(id, body);
    }

    @Patch('tenants/:id/members/:userId')
    changeMemberRole(
        @Param('id') id: string,
        @Param('userId') userId: string,
        @Body() body: ChangeMemberRoleDto,
    ): Promise<PlatformMemberDto> {
        return this.members.changeRole(id, userId, body.role);
    }

    @Delete('tenants/:id/members/:userId')
    @HttpCode(HttpStatus.NO_CONTENT)
    removeMember(@Param('id') id: string, @Param('userId') userId: string): Promise<void> {
        return this.members.remove(id, userId);
    }

    /**
     * Concede um PlatformRole: claim no Firebase, usuário no Postgres (criado se faltar),
     * PlatformAccess e vínculos SUPPORT conforme o papel.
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

        const dbUser =
            (await this.prisma.user.findUnique({ where: { firebaseUid: uid } })) ??
            (await this.createUserFromFirebase(firebaseUser));

        await this.prisma.platformAccess.upsert({
            where: { userId: dbUser.id },
            create: { userId: dbUser.id, role: body.role, grantedByUserId: admin.userId },
            update: { role: body.role, grantedByUserId: admin.userId },
        });
        // Admin e Suporte ganham SUPPORT em todos os tenants; os outros papéis perdem.
        await this.memberships.syncSupportForUser(dbUser.id);

        return { uid, email: firebaseUser.email, role: body.role };
    }

    private async createUserFromFirebase(firebaseUser: UserRecord): Promise<{ id: string }> {
        if (!firebaseUser.email) {
            throw new CodedHttpException(
                HttpStatus.BAD_REQUEST,
                ErrorCode.VALIDATION_ERROR,
                'Usuário Firebase sem e-mail',
            );
        }
        return this.prisma.user.create({
            data: {
                firebaseUid: firebaseUser.uid,
                email: firebaseUser.email,
                name: firebaseUser.displayName ?? firebaseUser.email.split('@')[0],
                phone: firebaseUser.phoneNumber ?? null,
                isFounder: false,
            },
        });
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
