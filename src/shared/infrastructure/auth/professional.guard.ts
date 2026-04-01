import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { MembershipRole } from '@prisma/client';
import { PrismaService } from '../persistence/prisma.service';

const ALLOWED_ROLES: MembershipRole[] = [
    MembershipRole.PROFESSIONAL,
    MembershipRole.RECEPTION,
    MembershipRole.ADMIN,
];

@Injectable()
export class ProfessionalGuard implements CanActivate {
    constructor(private readonly prisma: PrismaService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const user: { userId: string } | undefined = request.user;
        const tenantId = request.tenantCtx?.tenantId as string | undefined;
        const membershipRole = request.tenantCtx?.membershipRole as MembershipRole | undefined;

        if (!user || !tenantId) {
            throw new ForbiddenException('Contexto de tenant e usuário obrigatórios');
        }

        if (!membershipRole || !ALLOWED_ROLES.includes(membershipRole)) {
            throw new ForbiddenException(
                'Acesso restrito a profissionais, recepção ou administradores do tenant',
            );
        }

        const profile = await this.prisma.professionalProfile.findUnique({
            where: {
                tenantId_userId: {
                    tenantId,
                    userId: user.userId,
                },
            },
        });

        if (!profile) {
            throw new ForbiddenException('Perfil de profissional não encontrado neste tenant');
        }

        request.professionalProfileId = profile.id;
        request.professionalProfile = profile;

        return true;
    }
}
