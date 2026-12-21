import { PlanCode } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { GetPresenciaLevelPrismaAdapter } from './entitlement.prisma.adapter';

function adapterFor(plan: PlanCode | null, features: unknown = '{}') {
    const prisma = {
        entitlement: {
            findUnique: vi.fn(async () => (plan ? { plan, features } : null)),
        },
    };
    return new GetPresenciaLevelPrismaAdapter(prisma as never);
}

describe('GetPresenciaLevelPrismaAdapter', () => {
    it.each([
        ['essential', 1],
        ['pro', 2],
        ['studio', 2],
        ['ouvidoria', 1],
        ['kontal', 1],
        ['enterprise', 1],
    ] as const)('plano %s tem nível %i', async (plan, level) => {
        expect(await adapterFor(plan).getPresenciaLevel('t1')).toBe(level);
    });

    it('todo plano do enum tem nível definido', async () => {
        for (const plan of Object.values(PlanCode)) {
            expect([1, 2]).toContain(await adapterFor(plan).getPresenciaLevel('t1'));
        }
    });

    it('sem entitlement vale o nível 1, e a feature presenciaLevel sobrepõe o plano', async () => {
        expect(await adapterFor(null).getPresenciaLevel('t1')).toBe(1);
        expect(await adapterFor('enterprise', '{"presenciaLevel":2}').getPresenciaLevel('t1')).toBe(
            2,
        );
    });
});
