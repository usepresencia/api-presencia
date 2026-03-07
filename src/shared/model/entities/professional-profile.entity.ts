import { ServiceEntity } from '@/shared/model/entities/service.entity';

/**
 * Domain entity: ProfessionalProfile (professional profile within a tenant).
 * Rules: non-empty name; tenantId required; one profile per user per tenant.
 */
export class ProfessionalProfileEntity {
    private constructor(
        public readonly id: string,
        public readonly tenantId: string,
        public readonly userId: string,
        public readonly displayName: string,
        public readonly photoUrl: string | null,
        public readonly roleTitle: string | null,
        public readonly bio: string | null,
        public readonly isSponsor: boolean,
        public readonly isHomeService: boolean,
        public readonly isInPerson: boolean,
        public readonly isVerified: boolean,
        public readonly allowOverrun: boolean,
        public readonly badgeText: string | null,
        public readonly shareProfileUrl: string | null,
        public readonly portfolioImageUrls: string[],
        public readonly ratingAvg: number,
        public readonly reviewCount: number,
        public readonly services: ServiceEntity[],
        public readonly createdAt?: Date,
        public readonly updatedAt?: Date,
    ) {}

    static create(params: {
        id: string;
        tenantId: string;
        userId: string;
        displayName: string;
        photoUrl?: string | null;
        roleTitle?: string | null;
        bio?: string | null;
        isSponsor?: boolean;
        isHomeService?: boolean;
        isInPerson?: boolean;
        isVerified?: boolean;
        allowOverrun?: boolean;
        badgeText?: string | null;
        shareProfileUrl?: string | null;
        portfolioImageUrls?: string[];
        ratingAvg?: number;
        reviewCount?: number;
        services?: ServiceEntity[];
    }): ProfessionalProfileEntity {
        const displayName = params.displayName?.trim();
        if (!displayName) throw new Error('Nome do profissional é obrigatório');
        if (!params.tenantId) throw new Error('TenantId é obrigatório');
        if (!params.userId) throw new Error('UserId é obrigatório');

        return new ProfessionalProfileEntity(
            params.id,
            params.tenantId,
            params.userId,
            displayName,
            params.photoUrl ?? null,
            params.roleTitle ?? null,
            params.bio ?? null,
            params.isSponsor ?? false,
            params.isHomeService ?? false,
            params.isInPerson ?? true,
            params.isVerified ?? false,
            params.allowOverrun ?? false,
            params.badgeText ?? null,
            params.shareProfileUrl ?? null,
            params.portfolioImageUrls ?? [],
            params.ratingAvg ?? 0,
            params.reviewCount ?? 0,
            params.services ?? [],
            undefined,
            undefined,
        );
    }

    static fromPersistence(data: {
        id: string;
        tenantId: string;
        userId: string;
        displayName: string;
        photoUrl: string | null;
        roleTitle: string | null;
        bio: string | null;
        isSponsor: boolean;
        isHomeService: boolean;
        isInPerson: boolean;
        isVerified: boolean;
        allowOverrun: boolean;
        badgeText: string | null;
        shareProfileUrl: string | null;
        portfolioImageUrls: string;
        ratingAvg: number;
        reviewCount: number;
        services?: Array<{
            id: string;
            professionalProfileId: string;
            tenantId: string;
            name: string;
            description: string | null;
            durationMinutes: number;
            price: number;
            imageUrl: string | null;
        }>;
        createdAt?: Date;
        updatedAt?: Date;
    }): ProfessionalProfileEntity {
        const services = (data.services ?? []).map(s =>
            ServiceEntity.fromPersistence({
                ...s,
                price: Number(s.price),
            }),
        );

        const portfolioUrls: string[] = (() => {
            try {
                return JSON.parse(data.portfolioImageUrls || '[]') as string[];
            } catch {
                return [];
            }
        })();

        return new ProfessionalProfileEntity(
            data.id,
            data.tenantId,
            data.userId,
            data.displayName,
            data.photoUrl,
            data.roleTitle,
            data.bio,
            data.isSponsor,
            data.isHomeService,
            data.isInPerson,
            data.isVerified,
            data.allowOverrun ?? false,
            data.badgeText,
            data.shareProfileUrl,
            portfolioUrls,
            Number(data.ratingAvg),
            data.reviewCount,
            services,
            data.createdAt,
            data.updatedAt,
        );
    }

    hasService(serviceId: string): boolean {
        return this.services.some(s => s.id === serviceId);
    }
}
