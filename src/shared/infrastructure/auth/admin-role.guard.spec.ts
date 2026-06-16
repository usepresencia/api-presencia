import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { MembershipRole } from '@prisma/client';
import { AdminRoleGuard } from './admin-role.guard';

function ctx(membershipRole?: MembershipRole): ExecutionContext {
    return {
        switchToHttp: () => ({
            getRequest: () => ({ tenantCtx: membershipRole ? { membershipRole } : undefined }),
        }),
    } as unknown as ExecutionContext;
}

describe('AdminRoleGuard', () => {
    const guard = new AdminRoleGuard();

    it('permite ADMIN do tenant', () => {
        expect(guard.canActivate(ctx(MembershipRole.ADMIN))).toBe(true);
    });

    it('permite SUPPORT (platform user equivalente a ADMIN)', () => {
        expect(guard.canActivate(ctx(MembershipRole.SUPPORT))).toBe(true);
    });

    it.each([MembershipRole.RECEPTION, MembershipRole.PROFESSIONAL, MembershipRole.CLIENT])(
        'bloqueia %s',
        role => {
            expect(() => guard.canActivate(ctx(role))).toThrow(ForbiddenException);
        },
    );

    it('bloqueia quando não há membershipRole', () => {
        expect(() => guard.canActivate(ctx())).toThrow(ForbiddenException);
    });
});
