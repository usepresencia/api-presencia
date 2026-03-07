import { Injectable } from '@nestjs/common';
import { ReviewEntity } from '@/shared/model/entities/review.entity';
import type { IReviewRepository } from '@/shared/model/repositories/review.repository.interface';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

@Injectable()
export class ReviewPrismaRepository implements IReviewRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findById(id: string): Promise<ReviewEntity | null> {
        const review = await this.prisma.review.findUnique({
            where: { id },
        });
        if (!review) return null;
        type ReviewRow = Parameters<typeof ReviewEntity.fromPersistence>[0];
        return ReviewEntity.fromPersistence(review as ReviewRow);
    }

    async findByAppointmentId(appointmentId: string): Promise<ReviewEntity | null> {
        const review = await this.prisma.review.findUnique({
            where: { appointmentId },
        });
        if (!review) return null;
        type ReviewRow = Parameters<typeof ReviewEntity.fromPersistence>[0];
        return ReviewEntity.fromPersistence(review as ReviewRow);
    }

    async findManyByProfessionalProfileId(
        professionalProfileId: string,
        take = 50,
    ): Promise<ReviewEntity[]> {
        const list = await this.prisma.review.findMany({
            where: { professionalProfileId },
            orderBy: { createdAt: 'desc' },
            take,
        });
        type ReviewRow = Parameters<typeof ReviewEntity.fromPersistence>[0];
        return list.map(r => ReviewEntity.fromPersistence(r as ReviewRow));
    }

    async findManyByProfessionalProfileIdWithUser(
        professionalProfileId: string,
        take = 20,
    ): Promise<
        Array<
            ReviewEntity & {
                userName: string;
                userAvatarUrl: string | null;
                createdAt: Date;
            }
        >
    > {
        const list = await this.prisma.review.findMany({
            where: { professionalProfileId },
            orderBy: { createdAt: 'desc' },
            take,
            include: {
                user: { select: { name: true, avatarUrl: true } },
                contact: { select: { name: true } },
            },
        });
        type ReviewRow = Parameters<typeof ReviewEntity.fromPersistence>[0];
        return list.map(r => ({
            ...ReviewEntity.fromPersistence(r as ReviewRow),
            userName: r.user?.name ?? r.contact?.name ?? 'Anônimo',
            userAvatarUrl: r.user?.avatarUrl ?? null,
            createdAt: r.createdAt,
        }));
    }

    async save(entity: ReviewEntity): Promise<void> {
        await this.prisma.review.create({
            data: {
                id: entity.id,
                tenantId: entity.tenantId,
                appointmentId: entity.appointmentId,
                professionalProfileId: entity.professionalProfileId,
                contactId: entity.contactId,
                userId: entity.userId,
                rating: entity.rating,
                comment: entity.comment,
                likeCount: entity.likeCount,
            },
        });
    }

    async incrementLikeCount(id: string): Promise<number> {
        const review = await this.prisma.review.update({
            where: { id },
            data: { likeCount: { increment: 1 } },
        });
        return review.likeCount;
    }
}
