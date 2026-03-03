import { Inject, Injectable } from '@nestjs/common';
import type { IReviewRepository } from '@/shared/model/repositories/review.repository.interface';
import { REVIEW_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';

export interface ProfessionalReviewItemDto {
    rating: number;
    comment: string | null;
}

@Injectable()
export class ProfessionalReviewsService {
    constructor(
        @Inject(REVIEW_REPOSITORY)
        private readonly reviewRepo: IReviewRepository,
    ) {}

    async listMyReviews(
        professionalProfileId: string,
        limit = 50,
    ): Promise<ProfessionalReviewItemDto[]> {
        const list = await this.reviewRepo.findManyByProfessionalProfileIdWithUser(
            professionalProfileId,
            limit,
        );
        return list.map(r => ({
            rating: r.rating,
            comment: r.comment,
        }));
    }
}
