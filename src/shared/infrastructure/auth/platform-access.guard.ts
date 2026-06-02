import {
    type CanActivate,
    type ExecutionContext,
    ForbiddenException,
    Injectable,
} from '@nestjs/common';
import type { SessionUser } from './auth-user.types';

@Injectable()
export class PlatformAccessGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
        const request = context.switchToHttp().getRequest();
        const user = request.user as SessionUser | undefined;

        if (!user || !user.isPlatformUser) {
            throw new ForbiddenException('Acesso restrito a utilizadores da plataforma');
        }

        return true;
    }
}
