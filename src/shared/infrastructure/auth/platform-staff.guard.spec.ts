import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { PlatformStaffGuard } from './platform-staff.guard';

function makeCtx(user: unknown): ExecutionContext {
    return {
        getHandler: () => () => undefined,
        getClass: () => class {},
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
}

function guardWith(roles: string[] | undefined) {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(roles) };
    return new PlatformStaffGuard(reflector as unknown as Reflector);
}

const platformUser = (platformRole: string) => ({ isPlatformUser: true, platformRole });

describe('PlatformStaffGuard', () => {
    it.each(['INTERNAL_ADMIN', 'INTERNAL_SUPPORT'])('aceita %s por padrão', role => {
        expect(guardWith(undefined).canActivate(makeCtx(platformUser(role)))).toBe(true);
    });

    it.each(['INTERNAL_BILLING', 'COPYWRITE'])('recusa %s por padrão', role => {
        expect(() => guardWith(undefined).canActivate(makeCtx(platformUser(role)))).toThrow(
            ForbiddenException,
        );
    });

    it('recusa usuário de tenant', () => {
        expect(() => guardWith(undefined).canActivate(makeCtx({ isPlatformUser: false }))).toThrow(
            ForbiddenException,
        );
    });

    it('respeita os papéis do @PlatformRoles', () => {
        const guard = guardWith(['INTERNAL_ADMIN', 'INTERNAL_SUPPORT', 'INTERNAL_BILLING']);
        expect(guard.canActivate(makeCtx(platformUser('INTERNAL_BILLING')))).toBe(true);
    });
});
