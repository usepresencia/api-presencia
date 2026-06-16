import { NotFoundException } from '@nestjs/common';
import { PlatformController } from './platform.controller';

describe('PlatformController.getUserTenants', () => {
    it('retorna memberships ativas no formato ClientTenant', async () => {
        const joinedAt = new Date('2026-01-15T10:00:00Z');
        const prisma = {
            user: { findUnique: vi.fn().mockResolvedValue({ id: 'u1' }) },
            membership: {
                findMany: vi.fn().mockResolvedValue([
                    {
                        tenantId: 't1',
                        role: 'ADMIN',
                        isActive: true,
                        joinedAt,
                        tenant: { id: 't1', name: 'Studio X', slug: 'studio-x', isSandbox: false },
                    },
                ]),
            },
        };
        const controller = new PlatformController(prisma as never, {} as never);

        const result = await controller.getUserTenants('fb-1');

        expect(prisma.user.findUnique).toHaveBeenCalledWith({
            where: { firebaseUid: 'fb-1' },
        });
        expect(prisma.membership.findMany).toHaveBeenCalledWith({
            where: { userId: 'u1', isActive: true },
            include: { tenant: true },
        });
        expect(result).toEqual([
            {
                tenantId: 't1',
                tenantName: 'Studio X',
                tenantSlug: 'studio-x',
                role: 'ADMIN',
                isActive: true,
                isSandbox: false,
                joinedAt,
            },
        ]);
    });

    it('usa fallbacks de nome/slug para tenants sandbox sem nome', async () => {
        const prisma = {
            user: { findUnique: vi.fn().mockResolvedValue({ id: 'u1' }) },
            membership: {
                findMany: vi.fn().mockResolvedValue([
                    {
                        tenantId: 'sandbox-tenant',
                        role: 'SUPPORT',
                        isActive: true,
                        joinedAt: null,
                        tenant: { id: 'sandbox-tenant', name: '', slug: null, isSandbox: true },
                    },
                ]),
            },
        };
        const controller = new PlatformController(prisma as never, {} as never);

        const result = await controller.getUserTenants('fb-1');

        expect(result[0].tenantName).toBe('Sandbox');
        expect(result[0].tenantSlug).toBe('sandbox');
    });

    it('lança NotFoundException quando o usuário não existe', async () => {
        const prisma = {
            user: { findUnique: vi.fn().mockResolvedValue(null) },
        };
        const controller = new PlatformController(prisma as never, {} as never);

        await expect(controller.getUserTenants('desconhecido')).rejects.toThrow(NotFoundException);
    });
});
