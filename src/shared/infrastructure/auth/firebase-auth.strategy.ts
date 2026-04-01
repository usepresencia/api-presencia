import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-custom';
import type { SessionUser, SessionUserMembership } from './auth-user.types';
import { MembershipRole } from '@prisma/client';
import { firebaseAuth } from './firebase.config';
import { PrismaService } from '../persistence/prisma.service';

const userInclude = {
    memberships: {
        where: { isActive: true },
        include: { tenant: true },
    },
    platformAccess: true,
} as const;

function toMembershipShape(m: {
    tenantId: string;
    userId: string;
    role: string;
    isActive: boolean;
    tenant: { id: string; name: string; slug: string | null };
}): SessionUserMembership {
    return {
        tenantId: m.tenantId,
        userId: m.userId,
        role: m.role as MembershipRole,
        isActive: m.isActive,
        tenant: { id: m.tenant.id, name: m.tenant.name, slug: m.tenant.slug },
    };
}

@Injectable()
export class FirebaseAuthStrategy extends PassportStrategy(Strategy, 'firebase') {
    private readonly logger = new Logger(FirebaseAuthStrategy.name);

    constructor(private prisma: PrismaService) {
        super();
    }

    async validate(req: { headers: { authorization?: string } }): Promise<SessionUser> {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            throw new UnauthorizedException('Token não fornecido');
        }

        const token = authHeader.substring(7);

        try {
            const decodedToken = await firebaseAuth().verifyIdToken(token);

            let user = await this.prisma.user.findUnique({
                where: { firebaseUid: decodedToken.uid },
                include: userInclude,
            });

            if (!user) {
                user = await this.prisma.user.create({
                    data: {
                        firebaseUid: decodedToken.uid,
                        email: decodedToken.email ?? '',
                        name: decodedToken.name ?? decodedToken.email?.split('@')[0] ?? 'User',
                        avatarUrl: decodedToken.picture,
                        phone: decodedToken.phone_number,
                    },
                    include: userInclude,
                });
            }

            const base = {
                userId: user.id,
                firebaseUid: user.firebaseUid,
                email: user.email,
                name: user.name,
                avatarUrl: user.avatarUrl,
                phone: user.phone,
                isFounder: user.isFounder,
                memberships: user.memberships.map(toMembershipShape),
                activationCompleted: decodedToken['activationCompleted'] === true,
            };

            if (user.platformAccess) {
                return { ...base, isPlatformUser: true, platformRole: user.platformAccess.role };
            }
            return { ...base, isPlatformUser: false };
        } catch (error) {
            this.logger.error(
                `Token validation failed: ${error instanceof Error ? error.message : String(error)}`,
                error instanceof Error ? error.stack : undefined,
            );
            throw new UnauthorizedException('Token Firebase inválido');
        }
    }
}
