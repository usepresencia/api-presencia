/**
 * Edição dos dados de um cliente pelo admin: nome do negócio, plano e dados do responsável
 * (nome, e-mail, telefone). O plano e o nome vivem no workspace do Firestore (que
 * ressincroniza o Entitlement a cada login) e no Postgres; o responsável vive na conta
 * Firebase, no usuário do Postgres e, para o telefone, em `users/{uid}`. O slug não muda.
 * @module platform/application
 */
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { PlanCode, Prisma } from '@prisma/client';
import { CodedHttpException, ErrorCode } from '@/shared/domain/errors/error-codes';
import { FirestoreService } from '@/shared/infrastructure/firestore/firestore.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import {
    type AccountChanges,
    type ExistingAccount,
    findFirebaseAccountByEmail,
    updateFirebaseAccount,
} from './firebase-accounts';
import { assertNoPendingPurchase } from './pending-purchase';

export interface UpdateTenantInput {
    businessName?: string;
    plan?: PlanCode;
    owner?: {
        name?: string;
        email?: string;
        phone?: string | null;
        /**
         * Confirma que, se o e-mail já pertence a outra conta, o cliente passa para ela
         * (a conta vira responsável e Administradora).
         */
        transfer?: boolean;
    };
}

export interface UpdateTenantResult {
    tenantId: string;
    name: string;
    plan: PlanCode | null;
    owner: { firebaseUid: string; name: string; email: string; phone: string | null };
}

/** Planos que têm configuração própria no produto e não se trocam por esta tela. */
const PRODUCT_PLANS: readonly (PlanCode | null)[] = ['ouvidoria', 'kontal', 'enterprise'];

const PRODUCT_PLAN_LABELS: Partial<Record<PlanCode, string>> = {
    ouvidoria: 'Ouvidoria',
    kontal: 'Kontal',
    enterprise: 'Enterprise',
};

@Injectable()
export class UpdateTenantService {
    private readonly logger = new Logger(UpdateTenantService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly firestore: FirestoreService,
    ) {}

    async update(tenantId: string, input: UpdateTenantInput): Promise<UpdateTenantResult> {
        const tenant = await this.prisma.tenant.findUnique({
            where: { id: tenantId },
            include: { owner: true, entitlement: true },
        });
        if (!tenant) {
            throw new CodedHttpException(
                HttpStatus.NOT_FOUND,
                ErrorCode.TENANT_NOT_FOUND,
                'Cliente não encontrado',
            );
        }

        const currentPlan = tenant.entitlement?.plan ?? null;
        const name = input.businessName?.trim();
        const nameChanged = name !== undefined && name !== tenant.name;
        const planChanged = input.plan !== undefined && input.plan !== currentPlan;
        const lockedPlan = PRODUCT_PLANS.find(plan => plan === currentPlan || plan === input.plan);
        if (planChanged && lockedPlan) {
            // Ouvidoria (gestor em `funcionarios`), Kontal (empresa própria) e Enterprise (acesso direto
            // ao admin de formulários) não se trocam por aqui.
            throw new CodedHttpException(
                HttpStatus.BAD_REQUEST,
                ErrorCode.VALIDATION_ERROR,
                `O plano ${PRODUCT_PLAN_LABELS[lockedPlan]} não pode ser trocado por esta tela`,
            );
        }

        const owner = tenant.owner;
        const ownerChanges: AccountChanges = {};
        const email = input.owner?.email?.trim().toLowerCase();
        const ownerName = input.owner?.name?.trim();
        if (ownerName !== undefined && ownerName !== owner.name) ownerChanges.name = ownerName;
        if (email !== undefined && email !== owner.email.toLowerCase()) ownerChanges.email = email;
        if (input.owner?.phone !== undefined && input.owner.phone !== owner.phone) {
            ownerChanges.phone = input.owner.phone;
        }

        // E-mail de outra conta: o e-mail identifica a conta e não dá para renomear a antiga.
        // Com confirmação explícita, a conta existente passa a ser a responsável.
        let transferTarget: ExistingAccount | null = null;
        if (ownerChanges.email !== undefined) {
            const found = await findFirebaseAccountByEmail(ownerChanges.email);
            if (found && found.uid !== owner.firebaseUid) {
                if (!input.owner?.transfer) {
                    throw new CodedHttpException(
                        HttpStatus.CONFLICT,
                        ErrorCode.OWNER_EMAIL_IN_USE,
                        'Este e-mail já pertence a outra conta',
                    );
                }
                if (ownerChanges.name !== undefined || ownerChanges.phone !== undefined) {
                    throw new CodedHttpException(
                        HttpStatus.BAD_REQUEST,
                        ErrorCode.VALIDATION_ERROR,
                        'Ao passar o cliente para outra conta, valem o nome e o telefone dela',
                    );
                }
                await assertNoPendingPurchase(this.firestore, this.prisma, found.uid);
                transferTarget = found;
            }
        }
        // Mudanças na conta do responsável atual (na troca de responsável, a conta antiga não muda).
        const accountChanges: AccountChanges = transferTarget ? {} : ownerChanges;
        const ownerChanged = Object.keys(accountChanges).length > 0;

        if (!nameChanged && !planChanged && !ownerChanged && !transferTarget) {
            return this.toResult(tenant.id, tenant.name, currentPlan, owner);
        }

        const workspaceId = tenant.firestoreWorkspaceId;
        const touchesWorkspace = workspaceId !== null && (nameChanged || planChanged);
        let previousAccount: AccountChanges = {};
        let previousWorkspace: Awaited<ReturnType<FirestoreService['getWorkspaceById']>> = null;
        let workspaceWritten = false;
        let phoneWritten = false;

        try {
            // Primeiro o que pode ser recusado de fora (Firebase valida e-mail e telefone).
            if (ownerChanged) {
                previousAccount = await updateFirebaseAccount(owner.firebaseUid, accountChanges);
            }
            if (touchesWorkspace) {
                previousWorkspace = await this.firestore.getWorkspaceById(workspaceId);
                await this.firestore.updateWorkspaceFields(workspaceId, {
                    businessName: nameChanged ? name : undefined,
                    planId: planChanged ? input.plan : undefined,
                });
                workspaceWritten = true;
            }
            if (accountChanges.phone !== undefined) {
                await this.firestore.updateUserPhone(owner.firebaseUid, accountChanges.phone);
                phoneWritten = true;
            }

            // O Postgres é o ponto de confirmação: se falhar, as etapas acima são desfeitas.
            const updatedOwner = await this.prisma.$transaction(async tx => {
                const data: { name?: string; ownerUserId?: string } = {};
                if (nameChanged) data.name = name;
                if (planChanged) {
                    await tx.entitlement.updateMany({
                        where: { tenantId: tenant.id },
                        data: { plan: input.plan },
                    });
                }
                let newOwner = owner;
                if (transferTarget) {
                    newOwner = await this.transferOwnership(tx, tenant.id, transferTarget);
                    data.ownerUserId = newOwner.id;
                } else if (ownerChanged) {
                    newOwner = await tx.user.update({
                        where: { id: owner.id },
                        data: accountChanges,
                    });
                }
                if (Object.keys(data).length > 0) {
                    await tx.tenant.update({ where: { id: tenant.id }, data });
                }
                return newOwner;
            });

            return this.toResult(
                tenant.id,
                nameChanged ? name : tenant.name,
                planChanged ? (input.plan ?? null) : currentPlan,
                updatedOwner,
            );
        } catch (err) {
            await this.rollback(owner, previousAccount, {
                workspaceId: workspaceWritten ? workspaceId : null,
                previousWorkspace,
                phoneWritten,
            });
            throw this.mapDatabaseError(err);
        }
    }

    /** A conta vira Administradora do cliente (o responsável antigo continua como Administrador). */
    private async transferOwnership(
        tx: Prisma.TransactionClient,
        tenantId: string,
        target: ExistingAccount,
    ) {
        const user = await tx.user.upsert({
            where: { firebaseUid: target.uid },
            create: {
                firebaseUid: target.uid,
                email: target.email,
                name: target.name,
                isFounder: false,
            },
            update: {},
        });
        const key = { tenantId_userId: { tenantId, userId: user.id } };
        await tx.membership.upsert({
            where: key,
            create: {
                tenantId,
                userId: user.id,
                role: 'ADMIN',
                isActive: true,
                joinedAt: new Date(),
            },
            update: { role: 'ADMIN', isActive: true },
        });
        await tx.professionalProfile.upsert({
            where: key,
            create: { tenantId, userId: user.id, displayName: user.name },
            // Quem era da equipe interna (perfil técnico) passa a aparecer como profissional.
            update: { isPlatformSupport: false },
        });
        return user;
    }

    private toResult(
        tenantId: string,
        name: string,
        plan: PlanCode | null,
        owner: { firebaseUid: string; name: string; email: string; phone: string | null },
    ): UpdateTenantResult {
        return {
            tenantId,
            name,
            plan,
            owner: {
                firebaseUid: owner.firebaseUid,
                name: owner.name,
                email: owner.email,
                phone: owner.phone,
            },
        };
    }

    /** Desfaz, sem lançar, o que já tinha sido gravado fora do Postgres. */
    private async rollback(
        owner: { firebaseUid: string; phone: string | null },
        previousAccount: AccountChanges,
        written: {
            workspaceId: string | null;
            previousWorkspace: Awaited<ReturnType<FirestoreService['getWorkspaceById']>>;
            phoneWritten: boolean;
        },
    ): Promise<void> {
        const attempt = async (label: string, fn: () => Promise<unknown>) => {
            try {
                await fn();
            } catch (err) {
                this.logger.warn(`Falha ao desfazer ${label}: ${String(err)}`);
            }
        };
        if (Object.keys(previousAccount).length > 0) {
            await attempt('conta Firebase', () =>
                updateFirebaseAccount(owner.firebaseUid, previousAccount),
            );
        }
        if (written.workspaceId && written.previousWorkspace) {
            const prev = written.previousWorkspace;
            await attempt('workspace', () =>
                this.firestore.updateWorkspaceFields(written.workspaceId as string, {
                    businessName: prev.onboarding?.businessName,
                    planId: prev.planId,
                }),
            );
        }
        if (written.phoneWritten) {
            await attempt('telefone', () =>
                this.firestore.updateUserPhone(
                    owner.firebaseUid,
                    previousAccount.phone !== undefined ? previousAccount.phone : owner.phone,
                ),
            );
        }
    }

    private mapDatabaseError(err: unknown): unknown {
        const code = err instanceof Error && 'code' in err ? (err as { code: unknown }).code : null;
        if (code === 'P2002') {
            return new CodedHttpException(
                HttpStatus.CONFLICT,
                ErrorCode.CONFLICT,
                'E-mail já usado por outra conta',
            );
        }
        return err;
    }
}
