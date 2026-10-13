/**
 * Slug do cliente (tenant): gerado do nome do negócio na criação e nunca
 * alterado depois. Usado na lista de Clientes e no filtro dos Logs do admin.
 * @module shared/application/tenants
 */
import type { Prisma } from '@prisma/client';

export const SLUG_MAX_LENGTH = 48;
const FALLBACK_SLUG = 'cliente';
/** Prefixo consultado no banco: cobre sufixos de até 8 caracteres. */
const QUERY_PREFIX_LENGTH = SLUG_MAX_LENGTH - 8;

/** Normaliza o nome: sem acento, minúsculo, só a-z, 0-9 e hífen. */
export function slugify(name: string): string {
    const slug = name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, SLUG_MAX_LENGTH)
        .replace(/-+$/, '');
    return slug || FALLBACK_SLUG;
}

/** Devolve `base` ou a primeira variação `base-N` que não está em `taken`. */
export function pickUniqueSlug(base: string, taken: ReadonlySet<string>): string {
    if (!taken.has(base)) return base;
    for (let n = 2; ; n++) {
        const suffix = `-${n}`;
        const head = base.slice(0, SLUG_MAX_LENGTH - suffix.length).replace(/-+$/, '');
        const candidate = `${head}${suffix}`;
        if (!taken.has(candidate)) return candidate;
    }
}

export type SlugDb = Pick<Prisma.TransactionClient, 'tenant'>;

/** Gera um slug livre para o nome, consultando os slugs já usados. */
export async function generateTenantSlug(db: SlugDb, name: string): Promise<string> {
    const base = slugify(name);
    const rows = await db.tenant.findMany({
        where: { slug: { startsWith: base.slice(0, QUERY_PREFIX_LENGTH) } },
        select: { slug: true },
    });
    const taken = new Set(rows.map(r => r.slug).filter((s): s is string => s !== null));
    return pickUniqueSlug(base, taken);
}
