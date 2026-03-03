import { MembershipRole } from '@prisma/client';

/**
 * Domain entity: Membership (user role within a tenant).
 * Rules: tenantId and userId required; valid role.
 */
export class MembershipEntity {
    private constructor(
        public readonly tenantId: string,
        public readonly userId: string,
        public readonly role: MembershipRole,
        public readonly isActive: boolean,
        public readonly invitedAt: Date | null,
        public readonly joinedAt: Date | null,
    ) {}

    static create(params: {
        tenantId: string;
        userId: string;
        role: MembershipRole;
        isActive?: boolean;
        invitedAt?: Date | null;
        joinedAt?: Date | null;
    }): MembershipEntity {
        if (!params.tenantId || !params.userId) {
            throw new Error('TenantId e UserId são obrigatórios');
        }

        return new MembershipEntity(
            params.tenantId,
            params.userId,
            params.role,
            params.isActive ?? true,
            params.invitedAt ?? null,
            params.joinedAt ?? new Date(),
        );
    }

    static fromPersistence(data: {
        tenantId: string;
        userId: string;
        role: MembershipRole;
        isActive: boolean;
        invitedAt: Date | null;
        joinedAt: Date | null;
    }): MembershipEntity {
        return new MembershipEntity(
            data.tenantId,
            data.userId,
            data.role,
            data.isActive,
            data.invitedAt,
            data.joinedAt,
        );
    }

    isAdmin(): boolean {
        return this.role === 'ADMIN';
    }

    isProfessional(): boolean {
        return this.role === 'PROFESSIONAL';
    }

    isClient(): boolean {
        return this.role === 'CLIENT';
    }
}
