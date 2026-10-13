/**
 * Regras da migração de Clientes e Usuários, sem I/O (testadas à parte).
 * @module maintenance
 */
import type { PlatformRole } from '@prisma/client';
import { pickUniqueSlug, slugify } from '@/shared/application/tenants/tenant-slug';
import { STAFF_ROLES } from '@/shared/infrastructure/auth/platform-staff.guard';

/** Slug para cada tenant real sem slug, evitando os já usados e os gerados antes. */
export function planSlugBackfill(
    tenants: Array<{ id: string; name: string; slug: string | null; isSandbox: boolean }>,
): Array<{ id: string; name: string; slug: string }> {
    const taken = new Set(tenants.map(t => t.slug).filter((s): s is string => s !== null));
    const plan: Array<{ id: string; name: string; slug: string }> = [];
    for (const t of tenants) {
        if (t.slug !== null || t.isSandbox) continue;
        const slug = pickUniqueSlug(slugify(t.name), taken);
        taken.add(slug);
        plan.push({ id: t.id, name: t.name, slug });
    }
    return plan;
}

/** Workspaces criados pelo admin antigo (id = uid do dono) que nunca viraram tenant. */
export function planAdminPendingWorkspaces(
    workspaces: Array<{
        id: string;
        ownerId: string;
        onboarding?: { businessName?: string };
        createdAt?: string;
    }>,
    tenantWorkspaceIds: ReadonlySet<string>,
): Array<{ id: string; businessName: string; createdAt: string | null }> {
    return workspaces
        .filter(w => w.id === w.ownerId && !tenantWorkspaceIds.has(w.id))
        .map(w => ({
            id: w.id,
            businessName: w.onboarding?.businessName ?? 'Sem Nome',
            createdAt: w.createdAt ?? null,
        }));
}

/**
 * O que sai junto com um workspace pendente aprovado. Quem já tem usuário no Postgres
 * (vínculo em algum cliente) mantém conta e `users/{uid}`: sem o doc, o login dela
 * volta como não ativado. O doc só sai quando aponta para o próprio workspace removido.
 */
export function planWorkspaceRemoval(input: {
    workspaceId: string;
    hasPostgresUser: boolean;
    userDocWorkspaceId: string | null;
}): { deleteUserDoc: boolean; deleteAccount: boolean } {
    const orphan = !input.hasPostgresUser && input.userDocWorkspaceId === input.workspaceId;
    return { deleteUserDoc: orphan, deleteAccount: orphan };
}

export function isStaffRole(role: unknown): boolean {
    return typeof role === 'string' && STAFF_ROLES.includes(role as PlatformRole);
}
