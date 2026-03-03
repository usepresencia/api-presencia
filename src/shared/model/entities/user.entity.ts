import { Email } from '@/shared/model/value-objects/email.vo';

/**
 * Domain entity: User (global identity via Firebase).
 * Rules: firebaseUid required; valid email; non-empty name.
 */
export class UserEntity {
    private constructor(
        public readonly id: string,
        public readonly firebaseUid: string,
        public readonly name: string,
        public readonly email: Email,
        public readonly avatarUrl: string | null,
        public readonly phone: string | null,
    ) {}

    static create(params: {
        id: string;
        firebaseUid: string;
        name: string;
        email: string;
        avatarUrl?: string | null;
        phone?: string | null;
    }): UserEntity {
        const name = params.name?.trim();
        if (!name) {
            throw new Error('Nome é obrigatório');
        }
        if (!params.firebaseUid) {
            throw new Error('Firebase UID é obrigatório');
        }
        const email = Email.create(params.email);

        return new UserEntity(
            params.id,
            params.firebaseUid,
            name,
            email,
            params.avatarUrl ?? null,
            params.phone ?? null,
        );
    }

    static fromPersistence(data: {
        id: string;
        firebaseUid: string;
        name: string;
        email: string;
        avatarUrl?: string | null;
        phone?: string | null;
    }): UserEntity {
        return new UserEntity(
            data.id,
            data.firebaseUid,
            data.name.trim(),
            Email.create(data.email),
            data.avatarUrl ?? null,
            data.phone ?? null,
        );
    }

    getEmailValue(): string {
        return this.email.getValue();
    }
}
