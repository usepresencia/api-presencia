import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { MembershipRole } from '@prisma/client';

@Injectable()
export class MembershipsService {
    constructor(private readonly prisma: PrismaService) {}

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

    async updateRole(tenantId: string, userId: string, role: MembershipRole) {
        return this.prisma.membership.update({
            where: {
                tenantId_userId: { tenantId, userId },
            },
            data: { role },
        });
    }

    async remove(tenantId: string, userId: string) {
        await this.prisma.membership.update({
            where: {
                tenantId_userId: { tenantId, userId },
            },
            data: { isActive: false },
        });
    }

    async list(tenantId: string) {
        return this.prisma.membership.findMany({
            where: { tenantId, isActive: true },
            include: { user: true },
            orderBy: { joinedAt: 'desc' },
        });
    }
}
