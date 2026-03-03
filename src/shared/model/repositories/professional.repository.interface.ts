import type { ProfessionalProfileEntity } from '@/shared/model/entities/professional-profile.entity';

/**
 * Interface de repositório: Professional (busca de profissionais).
 */
export interface IProfessionalRepository {
    findById(
        id: string,
        options?: {
            includeServices?: boolean;
        },
    ): Promise<ProfessionalProfileEntity | null>;

    findByTenantIdAndUserId(
        tenantId: string,
        userId: string,
    ): Promise<ProfessionalProfileEntity | null>;

    findMany(filters?: {
        roleTitle?: string;
        tenantId?: string;
        displayName?: string;
        isHomeService?: boolean;
        isInPerson?: boolean;
        take?: number;
    }): Promise<ProfessionalProfileEntity[]>;

    findNearby(lat: number, lng: number, radiusKm: number): Promise<ProfessionalProfileEntity[]>;

    getRoleTitles(tenantId: string): Promise<string[]>;

    updateRating(
        professionalProfileId: string,
        ratingAvg: number,
        reviewCount: number,
    ): Promise<void>;

    createProfile(data: {
        tenantId: string;
        userId: string;
        displayName: string;
        photoUrl?: string | null;
        roleTitle?: string | null;
        bio?: string | null;
    }): Promise<ProfessionalProfileEntity>;

    updateProfile(
        profileId: string,
        data: Partial<{
            displayName: string;
            photoUrl: string | null;
            roleTitle: string | null;
            bio: string | null;
            isSponsor: boolean;
            isHomeService: boolean;
            isInPerson: boolean;
            allowOverrun: boolean;
            badgeText: string | null;
            shareProfileUrl: string | null;
            portfolioImageUrls: string[];
        }>,
    ): Promise<ProfessionalProfileEntity>;
}
