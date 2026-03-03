/**
 * Domain entity: Tenant (organization/establishment).
 * Rules: non-empty name; unique slug; owner required.
 */
export class TenantEntity {
    private constructor(
        public readonly id: string,
        public readonly name: string,
        public readonly slug: string | null,
        public readonly ownerUserId: string,
    ) {}

    static create(params: {
        id: string;
        name: string;
        slug?: string | null;
        ownerUserId: string;
    }): TenantEntity {
        const name = params.name?.trim();
        if (!name) {
            throw new Error('Nome do tenant é obrigatório');
        }
        if (!params.ownerUserId) {
            throw new Error('Owner é obrigatório');
        }

        return new TenantEntity(params.id, name, params.slug ?? null, params.ownerUserId);
    }

    static fromPersistence(data: {
        id: string;
        name: string;
        slug: string | null;
        ownerUserId: string;
    }): TenantEntity {
        return new TenantEntity(data.id, data.name.trim(), data.slug, data.ownerUserId);
    }
}
