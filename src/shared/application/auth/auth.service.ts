/**
 * Autenticação e sessão: verificação de token Firebase, login, refresh, bootstrap.
 * @module shared/application/auth
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Injectable } from '@nestjs/common';
import { firebaseAuth } from '@/shared/infrastructure/auth/firebase.config';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { UserProfileDto } from '@/shared/presentation/common/dto/user.dto';
import { ContactLinkerService } from '@/shared/application/contacts/contact-linker.service';

@Injectable()
export class AuthService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly contactLinker: ContactLinkerService,
    ) {}

    /**
     * Verify Firebase token and sync user to database
     */
    async verifyAndSyncUser(firebaseToken: string): Promise<UserProfileDto> {
        const decodedToken = await firebaseAuth().verifyIdToken(firebaseToken);

        let user = await this.prisma.user.findUnique({
            where: { firebaseUid: decodedToken.uid },
        });

        if (!user) {
            user = await this.prisma.user.create({
                data: {
                    firebaseUid: decodedToken.uid,
                    email: decodedToken.email!,
                    name: decodedToken.name || decodedToken.email!.split('@')[0],
                    avatarUrl: decodedToken.picture,
                    phone: decodedToken.phone_number,
                },
            });
        }

        type UserRow = Parameters<AuthService['toUserProfile']>[0];
        return this.toUserProfile(user as UserRow);
    }

    /**
     * Validates Firebase token and tenant access. Returns userId if the user has
     * platform access OR an active membership for the tenant; otherwise undefined.
     */
    async validateTokenAndTenantAccess(
        token: string,
        tenantId: string,
    ): Promise<{ userId: string } | undefined> {
        const decodedToken = await firebaseAuth().verifyIdToken(token);
        let user = await this.prisma.user.findUnique({
            where: { firebaseUid: decodedToken.uid },
            include: { platformAccess: true },
        });
        if (!user) {
            const created = await this.prisma.user.create({
                data: {
                    firebaseUid: decodedToken.uid,
                    email: decodedToken.email ?? '',
                    name: decodedToken.name ?? decodedToken.email?.split('@')[0] ?? 'User',
                    avatarUrl: decodedToken.picture,
                    phone: decodedToken.phone_number,
                },
            });
            user = await this.prisma.user.findUnique({
                where: { id: created.id },
                include: { platformAccess: true },
            });
            if (!user) return undefined;
        }
        if (user.platformAccess) {
            return { userId: user.id };
        }
        const membership = await this.prisma.membership.findUnique({
            where: { tenantId_userId: { tenantId, userId: user.id } },
        });
        if (!membership?.isActive) return undefined;
        return { userId: user.id };
    }

    /**
     * Get user memberships across tenants
     */
    async getUserMemberships(userId: string) {
        return this.prisma.membership.findMany({
            where: { userId, isActive: true },
            include: { tenant: true },
        });
    }

    /**
     * Create session bootstrap with user and tenant data.
     * Auto-links user to Contacts by phoneE164 / normalizedEmail (ContactLink).
     */
    async createSession(user: {
        userId: string;
        firebaseUid: string;
        email?: string | null;
        name?: string | null;
        avatarUrl?: string | null;
        phone?: string | null;
        isFounder?: boolean;
    }) {
        const memberships = await this.getUserMemberships(user.userId);

        await this.contactLinker.linkByUserIdentity({
            userId: user.userId,
            phone: user.phone ?? undefined,
            email: user.email ?? undefined,
        });

        const sessionData = {
            user: {
                id: user.userId,
                firebaseUid: user.firebaseUid,
                email: user.email,
                name: user.name,
                avatarUrl: user.avatarUrl,
                phone: user.phone,
                isFounder: user.isFounder,
            },
            tenants: memberships.map(m => ({
                tenantId: m.tenantId,
                tenantName: m.tenant.name,
                tenantSlug: m.tenant.slug,
                role: m.role,
                isActive: m.isActive,
                joinedAt: m.joinedAt,
            })),
        };

        return sessionData;
    }

    toUserProfile(user: {
        id: string;
        firebaseUid: string;
        name: string;
        email: string;
        avatarUrl: string | null;
        phone: string | null;
        isFounder: boolean;
        createdAt: Date;
        updatedAt: Date;
    }): UserProfileDto {
        return {
            id: user.id,
            firebaseUid: user.firebaseUid,
            name: user.name,
            email: user.email,
            avatarUrl: user.avatarUrl ?? undefined,
            phone: user.phone ?? undefined,
            isFounder: user.isFounder,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt,
        };
    }
}
