import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { MembershipRole } from '@prisma/client';
import { ignoreUniqueConstraint } from '@/shared/utils/prisma.utils';
import { STAFF_ROLES } from '@/shared/infrastructure/auth/platform-staff.guard';

@Injectable()
export class MembershipsService {
    constructor(private readonly prisma: PrismaService) {}

    /**
     * Convida um usuário existente para o tenant com o role informado.
     * @throws NotFoundException se o usuário com o e-mail não existir
     * @throws ConflictException se o usuário já for membro do tenant
     */
    async invite(tenantId: string, email: string, role: MembershipRole) {
        const user = await this.prisma.user.findUnique({
            where: { email },
        });

        if (!user) {
            throw new NotFoundException('Usuário não encontrado');
        }

        const existing = await this.prisma.membership.findUnique({
            where: {
                tenantId_userId: { tenantId, userId: user.id },
            },
        });

        if (existing) {
            throw new ConflictException('Usuário já é membro deste tenant');
        }

        return this.prisma.membership.create({
            data: {
                tenantId,
                userId: user.id,
                role,
                isActive: true,
                invitedAt: new Date(),
                joinedAt: new Date(),
            },
            include: { user: true },
        });
    }

    /** Atualiza o role de um membro existente no tenant. */
    async updateRole(tenantId: string, userId: string, role: MembershipRole) {
        return this.prisma.membership.update({
            where: {
                tenantId_userId: { tenantId, userId },
            },
            data: { role },
        });
    }

    /** Desativa a membership de um usuário no tenant (soft-delete). */
    async remove(tenantId: string, userId: string) {
        await this.prisma.membership.update({
            where: {
                tenantId_userId: { tenantId, userId },
            },
            data: { isActive: false },
        });
    }

    /** Lista memberships ativas de um tenant, incluindo dados do usuário. */
    async list(tenantId: string) {
        return this.prisma.membership.findMany({
            where: { tenantId, isActive: true },
            include: { user: true },
            orderBy: { joinedAt: 'desc' },
        });
    }

    /**
     * Garante membership SUPPORT e ProfessionalProfile em todos os tenants (incluindo sandbox) para Admin e
     * Suporte da plataforma; para outros papéis, remove os vínculos SUPPORT.
     * Chamado quando PlatformAccess é concedido ou alterado.
     * Usa upsert com update vazio — não sobrescreve roles ou dados de perfil já existentes.
     */
    async syncSupportForUser(userId: string): Promise<void> {
        const [tenants, user] = await Promise.all([
            this.prisma.tenant.findMany({
                select: { id: true },
            }),
            this.prisma.user.findUniqueOrThrow({
                where: { id: userId },
                select: { name: true, avatarUrl: true, platformAccess: { select: { role: true } } },
            }),
        ]);

        // Só Admin e Suporte atendem clientes; Billing e Redator não ficam com SUPPORT.
        const role = user.platformAccess?.role;
        if (!role || !STAFF_ROLES.includes(role)) {
            await this.removeSupportForUser(userId);
            return;
        }

        await Promise.all(
            tenants.map(async t => {
                await this.prisma.membership
                    .upsert({
                        where: { tenantId_userId: { tenantId: t.id, userId } },
                        create: {
                            tenantId: t.id,
                            userId,
                            role: MembershipRole.SUPPORT,
                            isActive: true,
                            joinedAt: new Date(),
                        },
                        update: {},
                    })
                    .catch(ignoreUniqueConstraint);

                await this.prisma.professionalProfile
                    .upsert({
                        where: { tenantId_userId: { tenantId: t.id, userId } },
                        create: {
                            tenantId: t.id,
                            userId,
                            displayName: user.name,
                            photoUrl: user.avatarUrl ?? null,
                            // Perfil técnico da equipe: nunca aparece em listagens do cliente.
                            isPlatformSupport: true,
                        },
                        update: {},
                    })
                    .catch(ignoreUniqueConstraint);
            }),
        );
    }

    /**
     * Garante membership SUPPORT e ProfessionalProfile para todos os usuários de plataforma em um tenant específico.
     * Chamado quando um novo tenant é criado.
     * Usa upsert com update vazio — não sobrescreve roles ou dados de perfil já existentes.
     */
    async syncSupportForTenant(tenantId: string): Promise<void> {
        const platformUsers = await this.prisma.platformAccess.findMany({
            where: { role: { in: [...STAFF_ROLES] } },
            select: {
                userId: true,
                user: { select: { name: true, avatarUrl: true } },
            },
        });

        await Promise.all(
            platformUsers.map(async p => {
                await this.prisma.membership
                    .upsert({
                        where: { tenantId_userId: { tenantId, userId: p.userId } },
                        create: {
                            tenantId,
                            userId: p.userId,
                            role: MembershipRole.SUPPORT,
                            isActive: true,
                            joinedAt: new Date(),
                        },
                        update: {},
                    })
                    .catch(ignoreUniqueConstraint);

                await this.prisma.professionalProfile
                    .upsert({
                        where: { tenantId_userId: { tenantId, userId: p.userId } },
                        create: {
                            tenantId,
                            userId: p.userId,
                            displayName: p.user.name,
                            photoUrl: p.user.avatarUrl ?? null,
                            isPlatformSupport: true,
                        },
                        update: {},
                    })
                    .catch(ignoreUniqueConstraint);
            }),
        );
    }

    /**
     * Remove memberships SUPPORT criadas automaticamente por PlatformAccess.
     * Chamado quando PlatformAccess é revogado.
     * Preserva memberships com outros roles (atribuídos manualmente por ADMINs).
     */
    async removeSupportForUser(userId: string): Promise<void> {
        await this.prisma.membership.deleteMany({
            where: { userId, role: MembershipRole.SUPPORT },
        });
    }
}
