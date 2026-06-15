import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { MembershipRole } from '@prisma/client';
import { ReceptionRoleGuard } from './reception-role.guard';

function ctx(membershipRole?: MembershipRole): ExecutionContext {
    return {
        switchToHttp: () => ({
            getRequest: () => ({ tenantCtx: membershipRole ? { membershipRole } : undefined }),
        }),
    } as unknown as ExecutionContext;
}

describe('ReceptionRoleGuard', () => {
    const guard = new ReceptionRoleGuard();

    it.each([MembershipRole.ADMIN, MembershipRole.SUPPORT, MembershipRole.RECEPTION])(
        'permite %s',
        role => {
            expect(guard.canActivate(ctx(role))).toBe(true);
        },
    );

    it.each([MembershipRole.PROFESSIONAL, MembershipRole.CLIENT])('bloqueia %s', role => {
        expect(() => guard.canActivate(ctx(role))).toThrow(ForbiddenException);
    });

    it('bloqueia quando não há membershipRole', () => {
        expect(() => guard.canActivate(ctx())).toThrow(ForbiddenException);
    });
});
