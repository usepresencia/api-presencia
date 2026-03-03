import { Inject, Injectable } from '@nestjs/common';
import type { IProfessionalRepository } from '@/shared/model/repositories/professional.repository.interface';
import type { IFavoriteRepository } from '@/shared/model/repositories/favorite.repository.interface';
import type { IReviewRepository } from '@/shared/model/repositories/review.repository.interface';
import {
    PROFESSIONAL_REPOSITORY,
    FAVORITE_REPOSITORY,
    REVIEW_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { AvailabilitySlotsService } from '@/shared/application/availability/availability-slots.service';

@Injectable()
export class ProfessionalsService {
    constructor(
        @Inject(PROFESSIONAL_REPOSITORY)
        private readonly professionalRepo: IProfessionalRepository,
        @Inject(FAVORITE_REPOSITORY)
        private readonly favoriteRepo: IFavoriteRepository,
        @Inject(REVIEW_REPOSITORY)
        private readonly reviewRepo: IReviewRepository,
        private readonly availabilitySlotsService: AvailabilitySlotsService,
    ) {}

    async getRecommended(tenantId: string, userId: string | null, limit = 10) {
        const professionals = await this.professionalRepo.findMany({
            tenantId,
            take: limit * 2,
        });
        const favoriteIds = userId
            ? new Set(await this.favoriteRepo.findProfessionalIdsByUserId(userId))
            : new Set<string>();
        return professionals
            .sort(() => Math.random() - 0.5)
            .slice(0, limit)
            .map(p => this.toPreview(p, favoriteIds.has(p.id)));
    }

    async getNearby(
        tenantId: string,
        userId: string | null,
        lat: number,
        lng: number,
        radius: number,
        limit: number,
    ) {
        const professionals = await this.professionalRepo.findNearby(lat, lng, radius);
        if (!professionals.length) return [];
        const favoriteIds = userId
            ? new Set(await this.favoriteRepo.findProfessionalIdsByUserId(userId))
            : new Set<string>();
        return professionals.slice(0, limit).map(p => ({
            ...this.toPreview(p, favoriteIds.has(p.id)),
            distanceKm: 0,
        }));
    }

    async getById(id: string, userId: string | null) {
        const professional = await this.professionalRepo.findById(id, {
            includeServices: true,
        });
        if (!professional) return null;
        const isFavorite = userId ? await this.favoriteRepo.exists(userId, id) : false;
        const reviewsWithUser = await this.reviewRepo.findManyByProfessionalProfileIdWithUser(
            id,
            20,
        );
        const portfolioUrls = professional.portfolioImageUrls ?? [];
        return {
            id: professional.id,
            displayName: professional.displayName,
            photoUrl: professional.photoUrl,
            roleTitle: professional.roleTitle,
            bio: professional.bio,
            ratingAvg: professional.ratingAvg,
            reviewCount: professional.reviewCount,
            isSponsor: professional.isSponsor,
            isHomeService: professional.isHomeService,
            isInPerson: professional.isInPerson,
            isVerified: professional.isVerified,
            badgeText: professional.badgeText,
            shareProfileUrl: professional.shareProfileUrl,
            portfolioImageUrls: portfolioUrls,
            isFavorite,
            services: professional.services.map(s => ({
                id: s.id,
                name: s.name,
                description: s.description,
                durationMinutes: s.durationMinutes,
                price: s.getPriceValue(),
                imageUrl: s.imageUrl,
            })),
            reviews: reviewsWithUser.map(r => ({
                id: r.id,
                clientName: r.userName,
                clientPhotoUrl: r.userAvatarUrl,
                rating: r.rating,
                comment: r.comment ?? '',
                createdAt: r.createdAt,
            })),
        };
    }

    async search(
        tenantId: string,
        userId: string | null,
        filters: {
            roleTitle?: string;
            displayName?: string;
            isHomeService?: boolean;
            isInPerson?: boolean;
        },
    ) {
        const professionals = await this.professionalRepo.findMany({
            tenantId,
            roleTitle: filters.roleTitle,
            displayName: filters.displayName,
            isHomeService: filters.isHomeService,
            isInPerson: filters.isInPerson,
            take: 50,
        });
        const favoriteIds = userId
            ? new Set(await this.favoriteRepo.findProfessionalIdsByUserId(userId))
            : new Set<string>();
        return professionals.map(p => this.toPreview(p, favoriteIds.has(p.id)));
    }

    async getRoleTitles(tenantId: string) {
        return this.professionalRepo.getRoleTitles(tenantId);
    }

    /**
     * Returns available slot start times for a professional on a given date (YYYY-MM-DD).
     * Returns { standardStarts, quickFitStarts } (ISO datetime arrays).
     */
    async getAvailableSlots(
        tenantId: string,
        professionalProfileId: string,
        date: string,
        serviceId?: string,
    ) {
        return this.availabilitySlotsService.getAvailableSlots(
            tenantId,
            professionalProfileId,
            date,
            serviceId?.trim() ? { serviceId: serviceId.trim() } : undefined,
        );
    }

    private toPreview(
        p: {
            id: string;
            displayName: string;
            photoUrl: string | null;
            roleTitle: string | null;
            ratingAvg: number;
            reviewCount: number;
            isSponsor: boolean;
            isHomeService: boolean;
            isInPerson: boolean;
            badgeText: string | null;
        },
        isFavorite: boolean,
    ) {
        return {
            id: p.id,
            displayName: p.displayName,
            photoUrl: p.photoUrl,
            roleTitle: p.roleTitle,
            ratingAvg: p.ratingAvg,
            reviewCount: p.reviewCount,
            isSponsor: p.isSponsor,
            isHomeService: p.isHomeService,
            isInPerson: p.isInPerson,
            badgeText: p.badgeText,
            isFavorite,
        };
    }
}
