import {
    type CanActivate,
    type ExecutionContext,
    ForbiddenException,
    Injectable,
} from '@nestjs/common';
import type { AuthenticatedUser } from './auth-user.types';

/**
 * Restricts access to platform users with role ADMIN (e.g. coupon CRUD, platform config).
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
        const request = context.switchToHttp().getRequest();
        const user = request.user as AuthenticatedUser | undefined;

        if (!user || !user.isPlatformUser || user.platformRole !== 'INTERNAL_ADMIN') {
            throw new ForbiddenException('Acesso restrito a administradores da plataforma');
        }

        return true;
    }
}
