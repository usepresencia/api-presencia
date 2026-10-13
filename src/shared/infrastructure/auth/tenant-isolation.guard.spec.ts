import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { MembershipRole, PlatformRole } from '@prisma/client';
import { TenantIsolationGuard } from './tenant-isolation.guard';
import type { PrismaService } from '../persistence/prisma.service';

function makeCtx(user: unknown) {
    const request: {
        user: unknown;
        headers: Record<string, string>;
        query: Record<string, string>;
        tenantCtx?: { membershipRole: MembershipRole };
    } = {
        user,
        headers: { 'x-tenant-id': 't1' },
        query: {},
    };
    const ctx = {
        switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { ctx, request };
}

function prismaWithMembership(membership: unknown): PrismaService {
    return {
        membership: { findUnique: vi.fn().mockResolvedValue(membership) },
    } as unknown as PrismaService;
}

describe('TenantIsolationGuard — platform users', () => {
    it('bloqueia INTERNAL_BILLING mesmo sendo platform user', async () => {
        const guard = new TenantIsolationGuard(prismaWithMembership(null));
        const { ctx } = makeCtx({
            userId: 'u1',
            isPlatformUser: true,
            platformRole: PlatformRole.INTERNAL_BILLING,
        });
        await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('bloqueia COPYWRITE mesmo sendo platform user', async () => {
        const guard = new TenantIsolationGuard(prismaWithMembership(null));
        const { ctx } = makeCtx({
            userId: 'u1',
            isPlatformUser: true,
            platformRole: PlatformRole.COPYWRITE,
        });
        await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('permite INTERNAL_SUPPORT e resolve membershipRole = SUPPORT', async () => {
        const guard = new TenantIsolationGuard(prismaWithMembership(null));
        const { ctx, request } = makeCtx({
            userId: 'u1',
            isPlatformUser: true,
            platformRole: PlatformRole.INTERNAL_SUPPORT,
        });
        await expect(guard.canActivate(ctx)).resolves.toBe(true);
        expect(request.tenantCtx?.membershipRole).toBe(MembershipRole.SUPPORT);
    });

    it('permite INTERNAL_ADMIN', async () => {
        const guard = new TenantIsolationGuard(prismaWithMembership(null));
        const { ctx } = makeCtx({
            userId: 'u1',
            isPlatformUser: true,
            platformRole: PlatformRole.INTERNAL_ADMIN,
        });
        await expect(guard.canActivate(ctx)).resolves.toBe(true);
    });
});
