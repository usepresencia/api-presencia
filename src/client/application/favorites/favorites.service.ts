import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { IProfessionalRepository } from '@/shared/model/repositories/professional.repository.interface';
import type { IFavoriteRepository } from '@/shared/model/repositories/favorite.repository.interface';
import {
    PROFESSIONAL_REPOSITORY,
    FAVORITE_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';

@Injectable()
export class FavoritesService {
    constructor(
        @Inject(FAVORITE_REPOSITORY)
        private readonly favoriteRepo: IFavoriteRepository,
        @Inject(PROFESSIONAL_REPOSITORY)
        private readonly professionalRepo: IProfessionalRepository,
    ) {}

    async list(userId: string) {
        const professionalIds = await this.favoriteRepo.findProfessionalIdsByUserId(userId);
        const result = [];
        for (const id of professionalIds) {
            const pro = await this.professionalRepo.findById(id, { includeServices: false });
            if (!pro) continue;
            result.push({
                id: pro.id,
                displayName: pro.displayName,
                photoUrl: pro.photoUrl,
                roleTitle: pro.roleTitle,
                ratingAvg: pro.ratingAvg,
                reviewCount: pro.reviewCount,
                isSponsor: pro.isSponsor,
                isHomeService: pro.isHomeService,
                isInPerson: pro.isInPerson,
                badgeText: pro.badgeText,
                isFavorite: true,
            });
        }
        return result;
    }

    async add(userId: string, professionalProfileId: string): Promise<void> {
        const pro = await this.professionalRepo.findById(professionalProfileId, {
            includeServices: false,
        });
        if (!pro) throw new NotFoundException('Profissional não encontrado');
        await this.favoriteRepo.add(userId, professionalProfileId);
    }

    async remove(userId: string, professionalProfileId: string): Promise<void> {
        await this.favoriteRepo.remove(userId, professionalProfileId);
    }
}
