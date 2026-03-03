import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AppointmentStatus } from '@/shared/model/value-objects/appointment-status.vo';
import type { IAppointmentRepository } from '@/shared/model/repositories/appointment.repository.interface';
import type { IReviewRepository } from '@/shared/model/repositories/review.repository.interface';
import type { IProfessionalRepository } from '@/shared/model/repositories/professional.repository.interface';
import { ReviewEntity } from '@/shared/model/entities/review.entity';
import { ContactLinkerService } from '@/shared/application/contacts/contact-linker.service';
import {
    APPOINTMENT_REPOSITORY,
    REVIEW_REPOSITORY,
    PROFESSIONAL_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';

@Injectable()
export class ReviewsService {
    constructor(
        @Inject(APPOINTMENT_REPOSITORY)
        private readonly appointmentRepo: IAppointmentRepository,
        @Inject(REVIEW_REPOSITORY)
        private readonly reviewRepo: IReviewRepository,
        @Inject(PROFESSIONAL_REPOSITORY)
        private readonly professionalRepo: IProfessionalRepository,
        private readonly contactLinker: ContactLinkerService,
    ) {}

    async create(
        tenantId: string,
        appointmentId: string,
        userId: string,
        professionalProfileId: string,
        rating: number,
        comment?: string,
    ): Promise<{ id: string }> {
        const contactId = await this.contactLinker.getOrCreateContactIdForUser(tenantId, userId);
        const apt = await this.appointmentRepo.findById(appointmentId, contactId);
        if (!apt) throw new NotFoundException('Agendamento não encontrado');
        if (apt.status !== AppointmentStatus.finalized) {
            throw new BadRequestException('Só é possível avaliar agendamentos finalizados');
        }
        const existing = await this.reviewRepo.findByAppointmentId(appointmentId);
        if (existing) throw new BadRequestException('Este agendamento já foi avaliado');

        const review = ReviewEntity.create({
            id: randomUUID(),
            tenantId,
            appointmentId,
            professionalProfileId,
            contactId,
            userId,
            rating,
            comment,
        });
        await this.reviewRepo.save(review);

        const reviews = await this.reviewRepo.findManyByProfessionalProfileId(
            professionalProfileId,
            10000,
        );
        const ratingAvg =
            reviews.length > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
        await this.professionalRepo.updateRating(professionalProfileId, ratingAvg, reviews.length);
        return { id: review.id };
    }

    async like(reviewId: string): Promise<{ likeCount: number }> {
        const likeCount = await this.reviewRepo.incrementLikeCount(reviewId);
        return { likeCount };
    }
}
