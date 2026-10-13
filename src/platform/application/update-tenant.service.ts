/**
 * Edição dos dados de um cliente pelo admin: nome do negócio, plano e dados do responsável
 * (nome, e-mail, telefone). O plano e o nome vivem no workspace do Firestore (que
 * ressincroniza o Entitlement a cada login) e no Postgres; o responsável vive na conta
 * Firebase, no usuário do Postgres e, para o telefone, em `users/{uid}`. O slug não muda.
 * @module platform/application
 */
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { PlanCode } from '@prisma/client';
import { CodedHttpException, ErrorCode } from '@/shared/domain/errors/error-codes';
import { FirestoreService } from '@/shared/infrastructure/firestore/firestore.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { type AccountChanges, updateFirebaseAccount } from './firebase-accounts';

export interface UpdateTenantInput {
    businessName?: string;
    plan?: PlanCode;
    owner?: { name?: string; email?: string; phone?: string | null };
}

export interface UpdateTenantResult {
    tenantId: string;
    name: string;
    plan: PlanCode | null;
    owner: { firebaseUid: string; name: string; email: string; phone: string | null };
}

const OUVIDORIA: PlanCode = 'ouvidoria';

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
        if (planChanged && (currentPlan === OUVIDORIA || input.plan === OUVIDORIA)) {
            // A ouvidoria tem configuração própria (gestor em `funcionarios`); não se troca por aqui.
            throw new CodedHttpException(
                HttpStatus.BAD_REQUEST,
                ErrorCode.VALIDATION_ERROR,
                'O plano Ouvidoria não pode ser trocado por esta tela',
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
        const ownerChanged = Object.keys(ownerChanges).length > 0;

        if (!nameChanged && !planChanged && !ownerChanged) {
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
                previousAccount = await updateFirebaseAccount(owner.firebaseUid, ownerChanges);
            }
            if (touchesWorkspace) {
                previousWorkspace = await this.firestore.getWorkspaceById(workspaceId);
                await this.firestore.updateWorkspaceFields(workspaceId, {
                    businessName: nameChanged ? name : undefined,
                    planId: planChanged ? input.plan : undefined,
                });
                workspaceWritten = true;
            }
            if (ownerChanges.phone !== undefined) {
                await this.firestore.updateUserPhone(owner.firebaseUid, ownerChanges.phone);
                phoneWritten = true;
            }

            // O Postgres é o ponto de confirmação: se falhar, as etapas acima são desfeitas.
            const updatedOwner = await this.prisma.$transaction(async tx => {
                if (nameChanged) {
                    await tx.tenant.update({ where: { id: tenant.id }, data: { name } });
                }
                if (planChanged) {
                    await tx.entitlement.updateMany({
                        where: { tenantId: tenant.id },
                        data: { plan: input.plan },
                    });
                }
                return ownerChanged
                    ? tx.user.update({ where: { id: owner.id }, data: ownerChanges })
                    : owner;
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
