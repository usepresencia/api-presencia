/**
 * Domain entity: Review (appointment review).
 * Rules: one review per appointment; rating 1–5; only for finalized appointments; tenantId required.
 * contactId is required; userId is optional (WhatsApp contacts may not have a user account).
 */
const MIN_RATING = 1;
const MAX_RATING = 5;

export class ReviewEntity {
    private constructor(
        public readonly id: string,
        public readonly tenantId: string,
        public readonly appointmentId: string,
        public readonly professionalProfileId: string,
        public readonly contactId: string,
        public readonly userId: string | null,
        public readonly rating: number,
        public readonly comment: string | null,
        public readonly likeCount: number,
    ) {}

    static create(params: {
        id: string;
        tenantId: string;
        appointmentId: string;
        professionalProfileId: string;
        contactId: string;
        userId?: string | null;
        rating: number;
        comment?: string | null;
        likeCount?: number;
    }): ReviewEntity {
        if (!params.tenantId) throw new Error('TenantId é obrigatório');
        if (!params.contactId) throw new Error('ContactId é obrigatório');
        const rating = Math.min(MAX_RATING, Math.max(MIN_RATING, Math.floor(params.rating)));
        if (rating < MIN_RATING || rating > MAX_RATING) {
            throw new Error(`Avaliação deve ser entre ${MIN_RATING} e ${MAX_RATING}`);
        }
        return new ReviewEntity(
            params.id,
            params.tenantId,
            params.appointmentId,
            params.professionalProfileId,
            params.contactId,
            params.userId ?? null,
            rating,
            params.comment ?? null,
            params.likeCount ?? 0,
        );
    }

    static fromPersistence(data: {
        id: string;
        tenantId: string;
        appointmentId: string;
        professionalProfileId: string;
        contactId: string;
        userId: string | null;
        rating: number;
        comment: string | null;
        likeCount: number;
    }): ReviewEntity {
        return new ReviewEntity(
            data.id,
            data.tenantId,
            data.appointmentId,
            data.professionalProfileId,
            data.contactId,
            data.userId,
            data.rating,
            data.comment,
            data.likeCount,
        );
    }
}
