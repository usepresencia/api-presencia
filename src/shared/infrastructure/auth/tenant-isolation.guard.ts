import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../persistence/prisma.service';
import type { AuthenticatedUser } from './auth-user.types';

@Injectable()
export class TenantIsolationGuard implements CanActivate {
    constructor(private prisma: PrismaService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const user = request.user as AuthenticatedUser | undefined;

        if (!user) {
            throw new ForbiddenException('Usuário não autenticado');
        }

        const tenantId =
            (request.headers['x-tenant-id'] as string | undefined) ||
            (request.query.tenantId as string | undefined);

        if (!tenantId) {
            throw new ForbiddenException('Contexto de tenant obrigatório');
        }

        if (user.isPlatformUser) {
            request.tenantId = tenantId;
            request.membershipRole = user.platformRole;
            return true;
        }

        const membership = await this.prisma.membership.findUnique({
            where: {
                tenantId_userId: {
                    tenantId,
                    userId: user.userId,
                },
            },
        });

        if (!membership || !membership.isActive) {
            throw new ForbiddenException('Acesso negado a este tenant');
        }

        request.tenantId = tenantId;
        request.membershipRole = membership.role;

        return true;
    }
}
