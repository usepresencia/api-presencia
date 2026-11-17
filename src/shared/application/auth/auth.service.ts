/**
 * Autenticação e sessão: verificação de token Firebase, login, refresh, bootstrap.
 * @module shared/application/auth
 * @author Presencia <@presencia.com.br>
 */
import {
    Injectable,
    Logger,
    BadRequestException,
    ForbiddenException,
    InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { firebaseAuth } from '@/shared/infrastructure/auth/firebase.config';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { UserProfileDto } from '@/shared/presentation/common/dto/user.dto';
import { ContactLinkerService } from '@/shared/application/contacts/contact-linker.service';
import { FirestoreService } from '@/shared/infrastructure/firestore/firestore.service';
import type { SessionUser } from '@/shared/infrastructure/auth/auth-user.types';
import type { PlanCode } from '@prisma/client';
import { platformRoleSchema } from './auth.schemas';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TenantProvisionedEvent } from '@/shared/domain/events/tenant-provisioned.event';
import { generateTenantSlug } from '@/shared/application/tenants/tenant-slug';

/** Status de workspace (Firestore) que concedem acesso ao produto. */
const ENTITLED_WORKSPACE_STATUSES = new Set(['active', 'trial']);

@Injectable()
export class AuthService {
    private readonly logger = new Logger(AuthService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly contactLinker: ContactLinkerService,
        private readonly firestore: FirestoreService,
        private readonly config: ConfigService,
        private readonly eventEmitter: EventEmitter2,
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
            include: { tenant: { include: { entitlement: { select: { plan: true } } } } },
        });
    }

    /**
     * Troca um Firebase custom token por sessão.
     *
     * O serviço de pagamento gera um custom token (Admin SDK) com a claim
     * `activationCompleted: true`. Esse token não pode ser verificado com
     * `verifyIdToken()`: precisa primeiro ser trocado por um ID token via
     * Firebase Identity Toolkit REST API.
     */
    async claimSession(customToken: string) {
        const webApiKey = this.config.get<string>('FIREBASE_WEB_API_KEY');
        if (!webApiKey) {
            this.logger.error('[AuthService] FIREBASE_WEB_API_KEY não configurada');
            throw new InternalServerErrorException('Serviço de autenticação indisponível');
        }

        const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${webApiKey}`;
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: customToken, returnSecureToken: true }),
        });

        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            this.logger.warn(
                `[AuthService] claimSession: troca de token falhou: ${JSON.stringify(err)}`,
            );
            throw new BadRequestException('Custom token inválido ou expirado');
        }

        const { idToken } = (await res.json()) as { idToken: string };
        const decodedToken = await firebaseAuth().verifyIdToken(idToken);

        await firebaseAuth().setCustomUserClaims(decodedToken.uid, { activationCompleted: true });

        let user = await this.prisma.user.findUnique({
            where: { firebaseUid: decodedToken.uid },
            include: {
                memberships: { where: { isActive: true }, include: { tenant: true } },
                platformAccess: true,
            },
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
                include: {
                    memberships: { where: { isActive: true }, include: { tenant: true } },
                    platformAccess: true,
                },
            });
        }

        // Resolve platform role: Postgres é a fonte de verdade, mas no primeiro acesso
        // via claim o PlatformAccess ainda não existe: lê o custom claim como fallback.
        const claimResult = platformRoleSchema.safeParse(decodedToken['platformRole']);
        const resolvedPlatformRole =
            user.platformAccess?.role ?? (claimResult.success ? claimResult.data : null);

        const authenticatedUser = {
            userId: user.id,
            firebaseUid: user.firebaseUid,
            email: user.email,
            name: user.name,
            avatarUrl: user.avatarUrl,
            phone: user.phone,
            isFounder: user.isFounder,
            memberships: user.memberships.map(m => ({
                tenantId: m.tenantId,
                userId: m.userId,
                role: m.role,
                isActive: m.isActive,
                tenant: {
                    id: m.tenant.id,
                    name: m.tenant.name,
                    slug: m.tenant.slug,
                    isSandbox: m.tenant.isSandbox,
                },
            })),
            activationCompleted: decodedToken['activationCompleted'] === true,
            ...(resolvedPlatformRole
                ? { isPlatformUser: true as const, platformRole: resolvedPlatformRole }
                : { isPlatformUser: false as const }),
        };

        return this.createSession(authenticatedUser);
    }

    /**
     * Define a senha do usuário via Admin SDK e retorna a sessão atualizada.
     * Chamado pelo web-presencia no fluxo de primeiro login (setup de senha).
     *
     * Nota: `updateUser({ password })` revoga os refresh tokens existentes no
     * Firebase; o idToken corrente permanece válido até expirar (~1h), e o
     * web-presencia regrava os cookies com ele após esta chamada.
     *
     * Mapeamento de erros Firebase: auth/invalid-password → 400, auth/user-disabled → 403.
     */
    async setupPassword(user: SessionUser, password: string) {
        try {
            await firebaseAuth().updateUser(user.firebaseUid, { password });
        } catch (error: unknown) {
            const code =
                error instanceof Error && 'code' in error
                    ? (error as { code: unknown }).code
                    : undefined;
            if (code === 'auth/invalid-password') {
                throw new BadRequestException('Senha não atende à política de segurança');
            }
            if (code === 'auth/user-disabled') {
                throw new ForbiddenException('Usuário desabilitado');
            }
            throw error;
        }
        return this.createSession(user);
    }

    /**
     * Cria a sessão bootstrap com dados do usuário e tenants.
     *
     * Fluxo:
     * 1. Verifica a claim `activationCompleted` do token Firebase.
     * 2. Double-check no Firestore para mitigar claims stale (tokens têm validade de 1h).
     * 3. Se primeiro login (sem memberships): setup completo do workspace.
     * 4. Se login subsequente: sincroniza Entitlement e garante ProfessionalProfile.
     * 5. Auto-vincula usuário a Contacts por phoneE164 / normalizedEmail.
     */
    async createSession(user: SessionUser) {
        if (user.isPlatformUser) {
            let sandbox = await this.prisma.tenant.findUnique({ where: { id: 'sandbox-tenant' } });

            if (!sandbox) {
                try {
                    sandbox = await this.prisma.tenant.create({
                        data: {
                            id: 'sandbox-tenant',
                            name: 'AGF Sandbox',
                            slug: 'sandbox',
                            isSandbox: true,
                            ownerUserId: user.userId,
                        },
                    });
                } catch (err: unknown) {
                    const isUniqueConstraint =
                        err instanceof Error &&
                        'code' in err &&
                        (err as { code: string }).code === 'P2002';
                    if (isUniqueConstraint) {
                        sandbox = await this.prisma.tenant.findUnique({
                            where: { id: 'sandbox-tenant' },
                        });
                    } else {
                        throw err;
                    }
                }
            } else if (!sandbox.isSandbox) {
                // Auto-correção: Se o tenant id existir mas a flag estiver errada
                sandbox = await this.prisma.tenant.update({
                    where: { id: sandbox.id },
                    data: { isSandbox: true },
                });
            }

            if (sandbox) {
                try {
                    const otherSandboxMemberships = await this.prisma.membership.findMany({
                        where: {
                            userId: user.userId,
                            tenant: { isSandbox: true, id: { not: sandbox.id } },
                        },
                    });

                    await this.prisma.$transaction(async tx => {
                        for (const m of otherSandboxMemberships) {
                            await tx.membership.delete({
                                where: {
                                    tenantId_userId: { tenantId: m.tenantId, userId: user.userId },
                                },
                            });
                        }

                        await tx.membership.upsert({
                            where: {
                                tenantId_userId: { tenantId: sandbox.id, userId: user.userId },
                            },
                            create: {
                                tenantId: sandbox.id,
                                userId: user.userId,
                                role: 'ADMIN',
                                isActive: true,
                            },
                            update: { isActive: true },
                        });

                        // Garante que o Sandbox tenha um plano ativo para não quebrar features pagas
                        await tx.entitlement.upsert({
                            where: { tenantId: sandbox.id },
                            create: {
                                tenantId: sandbox.id,
                                isActive: true,
                                plan: 'pro',
                                features: '{}',
                            },
                            update: { isActive: true, plan: 'pro' },
                        });

                        // Garante que o usuário possua um perfil profissional neste tenant (exigido por ProfessionalGuard)
                        await tx.professionalProfile.upsert({
                            where: {
                                tenantId_userId: { tenantId: sandbox.id, userId: user.userId },
                            },
                            create: {
                                tenantId: sandbox.id,
                                userId: user.userId,
                                displayName: user.name,
                            },
                            update: {},
                        });
                    });

                    // Notifica outros módulos (como Presencia) para provisionar perfis/políticas default
                    this.eventEmitter.emit(
                        'tenant.provisioned',
                        new TenantProvisionedEvent(sandbox.id, 'beauty'), // Nicho default para sandbox
                    );
                } catch (err: unknown) {
                    const isUniqueConstraint =
                        err instanceof Error &&
                        'code' in err &&
                        (err as { code: string }).code === 'P2002';
                    if (!isUniqueConstraint) throw err;
                    // Request concorrente já criou o registro: sem ação necessária
                }
            }

            // Internal users must see ALL tenants regardless of membership sync state.
            // setupFirstLogin creates tenants directly (bypasses TenantsService), so
            // newly created tenants may not yet have SUPPORT memberships for platform users.
            // Merging all tenants with existing memberships preserves the correct role
            // when it exists and falls back to SUPPORT (consistent with TenantIsolationGuard).
            const [allTenants, userMemberships] = await Promise.all([
                this.prisma.tenant.findMany({
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                        isSandbox: true,
                        entitlement: { select: { plan: true } },
                    },
                    orderBy: { name: 'asc' },
                }),
                this.prisma.membership.findMany({
                    where: { userId: user.userId, isActive: true },
                }),
            ]);

            const membershipMap = new Map(userMemberships.map(m => [m.tenantId, m]));

            return {
                user: {
                    id: user.userId,
                    firebaseUid: user.firebaseUid,
                    email: user.email,
                    name: user.name,
                    avatarUrl: user.avatarUrl,
                    phone: user.phone,
                    isFounder: user.isFounder,
                    isPlatformUser: true as const,
                    platformRole: user.platformRole,
                    hasKontalAccess: user.hasKontalAccess ?? false,
                },
                tenants: allTenants.map(t => {
                    const m = membershipMap.get(t.id);
                    return {
                        tenantId: t.id,
                        tenantName: t.name || (t.isSandbox ? 'Sandbox' : 'Sem Nome'),
                        tenantSlug: t.slug || (t.isSandbox ? 'sandbox' : null),
                        role: m?.role ?? 'SUPPORT',
                        isActive: m?.isActive ?? true,
                        isSandbox: t.isSandbox,
                        joinedAt: m?.joinedAt ?? null,
                        plan: t.entitlement?.plan ?? null,
                    };
                }),
                isFirstLogin: false,
            };
        }

        let isActivationCompleted = user.activationCompleted;
        const fsUser = await this.firestore.getFirestoreUser(user.firebaseUid);

        // Convidado só do Kontal: sem ativação nem empresa no Presencia, o login o leva ao Kontal.
        if (
            user.hasKontalAccess &&
            fsUser?.activationStatus !== 'completed' &&
            (await this.getUserMemberships(user.userId)).length === 0
        )
            return { user: this.customerUser(user), tenants: [], isFirstLogin: false };

        // Auto-heal: Se o token estiver pendente, mas no Firestore já está Ativo,
        // sincroniza o Firebase Auth para incluir a claim e permite o login.
        if (!isActivationCompleted && fsUser?.activationStatus === 'completed') {
            this.logger.log(
                `[AuthService] Token stale para ${user.firebaseUid}. Atualizando custom claims.`,
            );
            const { customClaims } = await firebaseAuth().getUser(user.firebaseUid);
            await firebaseAuth().setCustomUserClaims(user.firebaseUid, {
                ...customClaims,
                activationCompleted: true,
            });
            isActivationCompleted = true;
        }

        if (!isActivationCompleted) {
            return { status: 'not_activated' as const };
        }

        if (fsUser?.activationStatus !== 'completed') {
            return { status: 'not_activated' as const };
        }

        let memberships = await this.getUserMemberships(user.userId);
        let isFirstLogin = false;

        if (memberships.length === 0) {
            await this.setupFirstLogin(fsUser, user.userId);
            memberships = await this.getUserMemberships(user.userId);
            isFirstLogin = true;

            // No primeiro login, o Firestore é a fonte da verdade para os dados do onboarding
            if (fsUser?.phone && user.phone !== fsUser.phone) {
                await this.prisma.user.update({
                    where: { id: user.userId },
                    data: { phone: fsUser.phone },
                });
                user.phone = fsUser.phone;
            }
        } else {
            const results = await Promise.allSettled(
                memberships.map(m => this.syncEntitlement(user.userId, m.tenantId)),
            );
            results.forEach((r, i) => {
                if (r.status === 'rejected') {
                    this.logger.warn(
                        `[AuthService] Sync Entitlement falhou para tenant ${memberships[i].tenantId}: ${r.reason}`,
                    );
                }
            });
        }

        await this.contactLinker.linkByUserIdentity({
            userId: user.userId,
            phone: user.phone ?? undefined,
            email: user.email ?? undefined,
        });

        return {
            user: this.customerUser(user),
            tenants: memberships.map(m => ({
                tenantId: m.tenantId,
                tenantName: m.tenant.name,
                tenantSlug: m.tenant.slug,
                role: m.role,
                isActive: m.isActive,
                isSandbox: m.tenant.isSandbox,
                joinedAt: m.joinedAt,
                plan: m.tenant.entitlement?.plan ?? null,
            })),
            isFirstLogin,
        };
    }

    /** Dados do usuário de cliente (não plataforma) devolvidos na sessão. */
    private customerUser(user: SessionUser & { isPlatformUser: false }) {
        return {
            id: user.userId,
            firebaseUid: user.firebaseUid,
            email: user.email,
            name: user.name,
            avatarUrl: user.avatarUrl,
            phone: user.phone,
            isFounder: user.isFounder,
            isPlatformUser: false as const,
            platformRole: null,
            hasKontalAccess: user.hasKontalAccess ?? false,
        };
    }

    /**
     * Valida o `membershipRole` lido do Firestore, campo escrito por outro repo
     * (web-admin-console). Um valor ausente indica o primeiro login do dono do
     * tenant (nenhum role explícito foi definido) e faz fallback legítimo para
     * ADMIN. Já um valor presente porém não reconhecido (typo, bug futuro na
     * escrita) faria o Prisma rejeitar a transação de setupFirstLogin com um
     * erro pouco acionável; aqui fazemos fallback seguro para RECEPTION, o role
     * menos privilegiado, e registramos um aviso.
     */
    private resolveMembershipRole(role: string | undefined): 'ADMIN' | 'RECEPTION' {
        if (role === 'ADMIN' || role === 'RECEPTION') return role;
        if (role === undefined) return 'ADMIN';
        this.logger.warn(
            `[AuthService] membershipRole inválido no Firestore: "${role}", usando RECEPTION como fallback`,
        );
        return 'RECEPTION';
    }

    /**
     * Setup completo do workspace no primeiro login do usuário.
     * Lê os dados já provisionados no Firestore pelo serviço externo de pagamento
     * e cria os registros locais necessários: Tenant, Membership, Entitlement,
     * ProfessionalProfile e Address.
     */
    private async setupFirstLogin(
        fsUser: Awaited<ReturnType<FirestoreService['getFirestoreUser']>>,
        userId: string,
    ): Promise<void> {
        if (!fsUser?.workspaceId) {
            this.logger.warn(`[AuthService] Firestore user sem workspaceId: setup ignorado`);
            return;
        }

        const workspace = await this.firestore.getWorkspaceById(fsUser.workspaceId);
        if (!workspace) {
            this.logger.warn(
                `[AuthService] Workspace ${fsUser.workspaceId} não encontrado no Firestore`,
            );
            return;
        }

        const workspaceId = fsUser.workspaceId;
        const isActive = ENTITLED_WORKSPACE_STATUSES.has(workspace.status);
        const plan = workspace.planId as PlanCode;

        await this.prisma.$transaction(async tx => {
            // O owner real do tenant é quem o Firestore aponta em workspace.ownerId
            // (pode ser diferente de quem está logando agora, ex.: um funcionario
            // RECEPTION fazendo o primeiro login antes do gestor).
            const ownerUser = await tx.user.findUnique({
                where: { firebaseUid: workspace.ownerId },
            });

            const businessName = workspace.onboarding?.businessName ?? workspaceId;
            const slug = await generateTenantSlug(tx, businessName);
            const tenant = await tx.tenant.upsert({
                where: { firestoreWorkspaceId: workspaceId },
                create: {
                    id: workspaceId,
                    name: businessName,
                    slug,
                    firestoreWorkspaceId: workspaceId,
                    ownerUserId: ownerUser?.id ?? userId,
                },
                update: {},
            });

            await tx.membership.upsert({
                where: { tenantId_userId: { tenantId: tenant.id, userId } },
                create: {
                    tenantId: tenant.id,
                    userId,
                    role: this.resolveMembershipRole(fsUser.membershipRole),
                    isActive: true,
                },
                update: {},
            });

            await tx.entitlement.upsert({
                where: { tenantId: tenant.id },
                create: { tenantId: tenant.id, isActive, plan, features: '{}' },
                update: { isActive, plan },
            });

            const user = await tx.user.findUnique({
                where: { id: userId },
                select: { name: true },
            });
            const profile = await tx.professionalProfile.upsert({
                where: { tenantId_userId: { tenantId: tenant.id, userId } },
                create: { tenantId: tenant.id, userId, displayName: user?.name ?? '' },
                update: {},
            });

            const addr = fsUser.address;
            if (addr?.street && addr.city && addr.state) {
                const existing = await tx.address.findFirst({
                    where: { professionalProfileId: profile.id, isPrimary: true },
                });
                if (!existing) {
                    await tx.address.create({
                        data: {
                            professionalProfileId: profile.id,
                            street: addr.street,
                            number: addr.number,
                            complement: addr.complement,
                            neighborhood: addr.neighborhood,
                            city: addr.city,
                            state: addr.state,
                            zipCode: addr.cep,
                            isPrimary: true,
                        },
                    });
                }
            }
        });

        this.eventEmitter.emit(
            'tenant.provisioned',
            new TenantProvisionedEvent(workspaceId, workspace.onboarding?.niche),
        );

        this.logger.log(`[AuthService] Workspace ${workspaceId} configurado para user ${userId}`);
    }

    /**
     * Sincroniza o Entitlement e garante que o ProfessionalProfile exista.
     * Chamado em logins subsequentes: falhas não bloqueiam o login.
     */
    private async syncEntitlement(userId: string, tenantId: string): Promise<void> {
        const tenant = await this.prisma.tenant.findUnique({
            where: { id: tenantId },
            select: { firestoreWorkspaceId: true },
        });

        if (!tenant?.firestoreWorkspaceId) {
            this.logger.warn(
                `[AuthService] Tenant ${tenantId} sem firestoreWorkspaceId: sync ignorado`,
            );
            return;
        }

        const workspace = await this.firestore.getWorkspaceById(tenant.firestoreWorkspaceId);
        if (!workspace) {
            this.logger.warn(
                `[AuthService] Workspace ${tenant.firestoreWorkspaceId} não encontrado no Firestore`,
            );
            return;
        }

        const isActive = ENTITLED_WORKSPACE_STATUSES.has(workspace.status);
        const plan = workspace.planId as PlanCode;

        await this.prisma.entitlement.upsert({
            where: { tenantId },
            create: { tenantId, isActive, plan, features: '{}' },
            update: { isActive, plan },
        });

        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { name: true },
        });
        await this.prisma.professionalProfile.upsert({
            where: { tenantId_userId: { tenantId, userId } },
            create: { tenantId, userId, displayName: user?.name ?? '' },
            update: {},
        });
    }

    /** Mapeia um registro de usuário do Prisma para o formato de resposta do perfil público. */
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
