import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { EnsureDefaultAssistantProfileService } from '@/presencia/application/personality/ensure-default-assistant-profile.service';
import { MembershipsService } from './memberships.service';

@Injectable()
export class TenantsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly ensureDefaultAssistantProfile: EnsureDefaultAssistantProfileService,
        private readonly memberships: MembershipsService,
    ) {}

    /**
     * Cria um novo tenant, atribui membership ADMIN ao owner, provisiona o perfil
     * padrão do assistente e sincroniza memberships SUPPORT para usuários de plataforma.
     *
     * @param ownerUserId - ID do usuário que será owner e ADMIN do tenant
     * @param name - Nome do tenant
     * @param slug - Slug único opcional
     */
    async create(ownerUserId: string, name: string, slug?: string) {
        const tenant = await this.prisma.tenant.create({
            data: {
                name,
                slug: slug || null,
                ownerUserId,
            },
        });

        await this.prisma.membership.create({
            data: {
                tenantId: tenant.id,
                userId: ownerUserId,
                role: 'ADMIN',
                isActive: true,
                joinedAt: new Date(),
            },
        });

        await this.ensureDefaultAssistantProfile.ensureDefaultProfileForTenant(tenant.id as string);

        // Garante membership SUPPORT para todos os usuários de plataforma neste novo tenant
        await this.memberships.syncSupportForTenant(tenant.id);

        return tenant;
    }

    /**
     * Retorna o tenant com suas memberships ativas.
     * @throws NotFoundException se o tenant não existir
     */
    async findById(tenantId: string) {
        const tenant = await this.prisma.tenant.findUnique({
            where: { id: tenantId },
            include: {
                memberships: {
                    where: { isActive: true },
                    include: { user: true },
                },
            },
        });

        if (!tenant) {
            throw new NotFoundException('Tenant não encontrado');
        }

        return tenant;
    }

    /**
     * Atualiza nome e/ou slug do tenant. Requer que o `userId` seja ADMIN.
     * @throws ForbiddenException se o usuário não for ADMIN
     */
    async update(tenantId: string, userId: string, data: { name?: string; slug?: string }) {
        await this.verifyAdmin(tenantId, userId);

        return this.prisma.tenant.update({
            where: { id: tenantId },
            data,
        });
    }

    /**
     * Remove o tenant e todos os seus dados em cascata. Apenas o owner pode executar.
     * @throws NotFoundException se o tenant não existir
     * @throws ForbiddenException se o `userId` não for o owner
     */
    async delete(tenantId: string, userId: string) {
        const tenant = await this.prisma.tenant.findUnique({
            where: { id: tenantId },
        });

        if (!tenant) {
            throw new NotFoundException('Tenant não encontrado');
        }

        if (tenant.ownerUserId !== userId) {
            throw new ForbiddenException('Apenas o owner pode deletar o tenant');
        }

        await this.prisma.tenant.delete({
            where: { id: tenantId },
        });
    }

    private async verifyAdmin(tenantId: string, userId: string) {
        const membership = await this.prisma.membership.findUnique({
            where: {
                tenantId_userId: { tenantId, userId },
            },
        });

        if (!membership || !membership.isActive || membership.role !== 'ADMIN') {
            throw new ForbiddenException('Acesso negado');
        }
    }
}
