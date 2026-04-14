import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-custom';
import type { SessionUser, SessionUserMembership } from './auth-user.types';
import { MembershipRole, PlatformRole } from '@prisma/client';
import { firebaseAuth } from './firebase.config';
import { PrismaService } from '../persistence/prisma.service';
import { ignoreUniqueConstraint } from '@/shared/utils/prisma.utils';

const VALID_PLATFORM_ROLES = new Set<string>(Object.values(PlatformRole));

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
    tenant: { id: string; name: string; slug: string | null; isSandbox: boolean };
}): SessionUserMembership {
    return {
        tenantId: m.tenantId,
        userId: m.userId,
        role: m.role as MembershipRole,
        isActive: m.isActive,
        tenant: {
            id: m.tenant.id,
            name: m.tenant.name,
            slug: m.tenant.slug,
            isSandbox: m.tenant.isSandbox,
        },
    };
}

@Injectable()
export class FirebaseAuthStrategy extends PassportStrategy(Strategy, 'firebase') {
    private readonly logger = new Logger(FirebaseAuthStrategy.name);

    constructor(private prisma: PrismaService) {
        super();
    }

    /**
     * Valida o Bearer token do Firebase, sincroniza o usuário no Postgres e resolve
     * memberships, PlatformAccess e role. Retorna o `SessionUser` que é injetado em `request.user`.
     *
     * @param req - Requisição HTTP contendo o header `Authorization: Bearer <token>`
     * @returns SessionUser com memberships e informações de plataforma resolvidas
     * @throws UnauthorizedException se o token for inválido ou ausente
     */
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

            // Resolve platform role: Postgres é a fonte de verdade após o primeiro login.
            // No primeiro login, o role vem da claim Firebase e o PlatformAccess é provisionado.
            let platformRole = user.platformAccess?.role ?? null;

            if (!platformRole) {
                const claimedRole = decodedToken['platformRole'] as string | undefined;
                if (claimedRole && VALID_PLATFORM_ROLES.has(claimedRole)) {
                    platformRole = claimedRole as PlatformRole;
                    let isNewRecord = false;
                    try {
                        const result = await this.prisma.platformAccess.upsert({
                            where: { userId: user.id },
                            create: { userId: user.id, role: platformRole },
                            update: {},
                        });
                        // upsert com update:{} retorna o registro existente sem modificá-lo;
                        // detectamos criação real comparando createdAt ≈ updatedAt
                        isNewRecord = result.createdAt.getTime() === result.updatedAt.getTime();
                    } catch (upsertError: unknown) {
                        // P2002 = unique constraint violation — a concurrent request already
                        // created the platformAccess record. Re-fetch it so we use the
                        // persisted role rather than the transient claim.
                        const isUniqueConstraint =
                            upsertError instanceof Error &&
                            'code' in upsertError &&
                            (upsertError as { code: string }).code === 'P2002';

                        if (isUniqueConstraint) {
                            const existing = await this.prisma.platformAccess.findUnique({
                                where: { userId: user.id },
                            });
                            platformRole = existing?.role ?? platformRole;
                        } else {
                            throw upsertError;
                        }
                    }

                    if (isNewRecord) {
                        // Primeiro provisionamento via claim: garante SUPPORT em todos os tenants
                        const tenants = await this.prisma.tenant.findMany({
                            select: { id: true },
                            where: { isSandbox: false },
                        });
                        await Promise.all(
                            tenants.map(t =>
                                this.prisma.membership
                                    .upsert({
                                        where: {
                                            tenantId_userId: { tenantId: t.id, userId: user.id },
                                        },
                                        create: {
                                            tenantId: t.id,
                                            userId: user.id,
                                            role: MembershipRole.SUPPORT,
                                            isActive: true,
                                            joinedAt: new Date(),
                                        },
                                        update: {},
                                    })
                                    .catch(ignoreUniqueConstraint),
                            ),
                        );
                    }
                }
            }

            if (platformRole) {
                return { ...base, isPlatformUser: true, platformRole };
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
