import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { PlatformRole } from '@prisma/client';
import { ProfessionalGuard } from './professional.guard';
import type { PrismaService } from '../persistence/prisma.service';

function makeCtx(user: unknown, tenantId = 't1') {
    const request: {
        user: unknown;
        tenantCtx?: { tenantId: string };
        professionalProfileId?: string;
        professionalProfile?: unknown;
    } = {
        user,
        tenantCtx: { tenantId },
    };
    const ctx = {
        switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { ctx, request };
}

describe('ProfessionalGuard — usuários de plataforma', () => {
    it('lança ForbiddenException para usuário comum sem perfil profissional', async () => {
        const prisma = {
            professionalProfile: {
                findUnique: vi.fn().mockResolvedValue(null),
                upsert: vi.fn(),
            },
        } as unknown as PrismaService;
        const guard = new ProfessionalGuard(prisma);
        const { ctx } = makeCtx({ userId: 'u1', isPlatformUser: false });

        await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
        expect(prisma.professionalProfile.upsert).not.toHaveBeenCalled();
    });

    it('cria perfil de suporte para usuário de plataforma sem perfil no tenant', async () => {
        const supportProfile = {
            id: 'support-profile-1',
            tenantId: 't1',
            userId: 'admin-1',
            isPlatformSupport: true,
        };
        const prisma = {
            professionalProfile: {
                findUnique: vi.fn().mockResolvedValue(null),
                upsert: vi.fn().mockResolvedValue(supportProfile),
            },
        } as unknown as PrismaService;
        const guard = new ProfessionalGuard(prisma);
        const { ctx, request } = makeCtx({
            userId: 'admin-1',
            name: 'Admin Teste',
            isPlatformUser: true,
            platformRole: PlatformRole.INTERNAL_SUPPORT,
        });

        await expect(guard.canActivate(ctx)).resolves.toBe(true);
        expect(prisma.professionalProfile.upsert).toHaveBeenCalledWith({
            where: { tenantId_userId: { tenantId: 't1', userId: 'admin-1' } },
            create: {
                tenantId: 't1',
                userId: 'admin-1',
                displayName: 'Admin Teste',
                isPlatformSupport: true,
            },
            update: {},
        });
        expect(request.professionalProfileId).toBe('support-profile-1');
        expect(request.professionalProfile).toBe(supportProfile);
    });

    it('reutiliza perfil profissional real do usuário de plataforma quando já existe', async () => {
        const ownProfile = { id: 'own-profile-1', tenantId: 't1', userId: 'admin-1' };
        const prisma = {
            professionalProfile: {
                findUnique: vi.fn().mockResolvedValue(ownProfile),
                upsert: vi.fn(),
            },
        } as unknown as PrismaService;
        const guard = new ProfessionalGuard(prisma);
        const { ctx, request } = makeCtx({
            userId: 'admin-1',
            name: 'Admin Teste',
            isPlatformUser: true,
            platformRole: PlatformRole.INTERNAL_ADMIN,
        });

        await expect(guard.canActivate(ctx)).resolves.toBe(true);
        expect(prisma.professionalProfile.upsert).not.toHaveBeenCalled();
        expect(request.professionalProfileId).toBe('own-profile-1');
    });
});
