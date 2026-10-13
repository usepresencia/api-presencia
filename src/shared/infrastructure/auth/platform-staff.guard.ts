import {
    type CanActivate,
    type ExecutionContext,
    ForbiddenException,
    Injectable,
    SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PlatformRole } from '@prisma/client';
import type { SessionUser } from './auth-user.types';

export const PLATFORM_ROLES_KEY = 'platformRoles';

/** Equipe que atende clientes: Admin e Suporte. */
export const STAFF_ROLES: readonly PlatformRole[] = ['INTERNAL_ADMIN', 'INTERNAL_SUPPORT'];

/** Sobrescreve, na rota ou no controller, os papéis aceitos pelo PlatformStaffGuard. */
export const PlatformRoles = (...roles: PlatformRole[]) => SetMetadata(PLATFORM_ROLES_KEY, roles);

/**
 * Restringe a rota a usuários de plataforma com papel em `STAFF_ROLES`, ou nos
 * papéis definidos por `@PlatformRoles`.
 */
@Injectable()
export class PlatformStaffGuard implements CanActivate {
    constructor(private readonly reflector: Reflector) {}

    canActivate(context: ExecutionContext): boolean {
        const roles =
            this.reflector.getAllAndOverride<PlatformRole[] | undefined>(PLATFORM_ROLES_KEY, [
                context.getHandler(),
                context.getClass(),
            ]) ?? STAFF_ROLES;
        const user = context.switchToHttp().getRequest().user as SessionUser | undefined;

        if (!user?.isPlatformUser || !roles.includes(user.platformRole)) {
            throw new ForbiddenException('Acesso restrito a este perfil da plataforma');
        }

        return true;
    }
}
