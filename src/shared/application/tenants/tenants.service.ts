import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { EnsureDefaultAssistantProfileService } from '@/presencia/application/personality/ensure-default-assistant-profile.service';

@Injectable()
export class TenantsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly ensureDefaultAssistantProfile: EnsureDefaultAssistantProfileService,
    ) {}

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

        return tenant;
    }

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

    async update(tenantId: string, userId: string, data: { name?: string; slug?: string }) {
        await this.verifyAdmin(tenantId, userId);

        return this.prisma.tenant.update({
            where: { id: tenantId },
            data,
        });
    }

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
