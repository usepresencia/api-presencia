import type { ReviewEntity } from '@/shared/model/entities/review.entity';

/**
 * Review repository contract (Model / Domain).
 * Infrastructure implementation uses Prisma.
 */
export interface IReviewRepository {
    findById(id: string): Promise<ReviewEntity | null>;

    findByAppointmentId(appointmentId: string): Promise<ReviewEntity | null>;

    findManyByProfessionalProfileId(
        professionalProfileId: string,
        take?: number,
    ): Promise<ReviewEntity[]>;

    findManyByProfessionalProfileIdWithUser(
        professionalProfileId: string,
        take?: number,
    ): Promise<
        Array<
            ReviewEntity & {
                userName: string;
                userAvatarUrl: string | null;
                createdAt: Date;
            }
        >
    >;

    save(entity: ReviewEntity): Promise<void>;

    incrementLikeCount(id: string): Promise<number>;
}
