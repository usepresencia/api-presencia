import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-custom';
import type { SessionUser, SessionUserMembership } from './auth-user.types';
import { MembershipRole } from '@prisma/client';
import { platformRoleSchema } from '@/shared/application/auth/auth.schemas';
import { firebaseAuth } from './firebase.config';
import { PrismaService } from '../persistence/prisma.service';
import { ignoreUniqueConstraint } from '@/shared/utils/prisma.utils';
import { hasKontalAccess } from './kontal-access';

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
                hasKontalAccess: hasKontalAccess(decodedToken),
            };

            // Resolve platform role: Postgres é a fonte de verdade após o primeiro login.
            // No primeiro login, o role vem da claim Firebase e o PlatformAccess é provisionado.
            let platformRole = user.platformAccess?.role ?? null;

            if (!platformRole) {
                const claimResult = platformRoleSchema.safeParse(decodedToken['platformRole']);
                if (claimResult.success) {
                    platformRole = claimResult.data;
                    let isNewRecord = false;
                    try {
                        await this.prisma.platformAccess.create({
                            data: { userId: user.id, role: platformRole },
                        });
                        isNewRecord = true;
                    } catch (createError: unknown) {
                        const isP2002 =
                            createError instanceof Error &&
                            'code' in createError &&
                            (createError as { code: string }).code === 'P2002';

                        if (!isP2002) {
                            throw createError;
                        }
                        // Record already exists — re-fetch to use the persisted role.
                        const existing = await this.prisma.platformAccess.findUnique({
                            where: { userId: user.id },
                        });
                        platformRole = existing?.role ?? platformRole;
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
            // Firebase auth errors have a code starting with 'auth/'
            const isFirebaseAuthError =
                error instanceof Error &&
                'code' in error &&
                typeof (error as { code: unknown }).code === 'string' &&
                (error as { code: string }).code.startsWith('auth/');

            if (isFirebaseAuthError) {
                this.logger.warn(`[Firebase] Token inválido: ${(error as Error).message}`);
                throw new UnauthorizedException('Token Firebase inválido');
            }

            if (error instanceof UnauthorizedException) {
                throw error;
            }

            // Infrastructure errors (DB, network) must propagate as 5xx.
            this.logger.error(
                `[Auth] Erro de infraestrutura ao validar token: ${error instanceof Error ? error.message : String(error)}`,
                error instanceof Error ? error.stack : undefined,
            );
            throw error;
        }
    }
}
