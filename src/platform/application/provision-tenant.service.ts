/**
 * Provisiona um cliente pelo admin: conta do responsável, workspace no
 * Firestore (id próprio), `users/{uid}` e, no Postgres, tenant, vínculo ADMIN,
 * entitlement e perfil. Espelha o primeiro login das compras (setupFirstLogin),
 * mas no momento do cadastro.
 * @module platform/application
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { PlanCode } from '@prisma/client';
import { generateTenantSlug } from '@/shared/application/tenants/tenant-slug';
import { MembershipsService } from '@/shared/application/tenants/memberships.service';
import { TenantProvisionedEvent } from '@/shared/domain/events/tenant-provisioned.event';
import { FirestoreService } from '@/shared/infrastructure/firestore/firestore.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import {
    type FirebaseAccount,
    discardCreatedAccount,
    ensureFirebaseAccount,
    markAccountActivated,
    sendActivationEmail,
} from './firebase-accounts';
import { assertNoPendingPurchase } from './pending-purchase';

export interface ProvisionTenantInput {
    businessName: string;
    ownerName: string;
    email: string;
    phone?: string;
    plan: PlanCode;
}

export interface ProvisionTenantResult {
    tenantId: string;
    slug: string;
    ownerFirebaseUid: string;
    accountCreated: boolean;
    activationEmailSent: boolean;
}

@Injectable()
export class ProvisionTenantService {
    private readonly logger = new Logger(ProvisionTenantService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly firestore: FirestoreService,
        private readonly memberships: MembershipsService,
        private readonly events: EventEmitter2,
        private readonly config: ConfigService,
    ) {}

    async provision(input: ProvisionTenantInput): Promise<ProvisionTenantResult> {
        const email = input.email.trim().toLowerCase();
        const account = await ensureFirebaseAccount({
            email,
            name: input.ownerName,
            phone: input.phone,
        });
        if (!account.created) {
            await assertNoPendingPurchase(this.firestore, this.prisma, account.uid);
        }

        let workspaceId: string | null = null;
        let userDocCreated = false;
        let tenant: { id: string; slug: string };
        try {
            workspaceId = await this.firestore.createWorkspace({
                ownerId: account.uid,
                status: 'trial',
                planId: input.plan,
                createdAt: new Date().toISOString(),
                onboarding: { businessName: input.businessName },
            });
            userDocCreated = await this.firestore.createUserDocIfMissing(account.uid, {
                workspaceId,
                phone: input.phone,
            });
            if (account.created) await markAccountActivated(account.uid);
            tenant = await this.createTenantRecords(account.uid, workspaceId, email, input);
        } catch (err) {
            await this.rollback(account, workspaceId, userDocCreated);
            throw err;
        }

        await this.memberships
            .syncSupportForTenant(tenant.id)
            .catch((err: unknown) =>
                this.logger.warn(
                    `Suporte da equipe não sincronizado em ${tenant.id}: ${String(err)}`,
                ),
            );
        this.events.emit('tenant.provisioned', new TenantProvisionedEvent(tenant.id));

        const activationEmailSent = account.created
            ? await sendActivationEmail(this.config.get<string>('FIREBASE_WEB_API_KEY'), email)
            : false;

        return {
            tenantId: tenant.id,
            slug: tenant.slug,
            ownerFirebaseUid: account.uid,
            accountCreated: account.created,
            activationEmailSent,
        };
    }

    private createTenantRecords(
        uid: string,
        workspaceId: string,
        email: string,
        input: ProvisionTenantInput,
    ): Promise<{ id: string; slug: string }> {
        return this.prisma.$transaction(async tx => {
            const owner = await tx.user.upsert({
                where: { firebaseUid: uid },
                create: {
                    firebaseUid: uid,
                    email,
                    name: input.ownerName,
                    phone: input.phone ?? null,
                },
                update: {},
            });
            const slug = await generateTenantSlug(tx, input.businessName);
            const tenant = await tx.tenant.create({
                data: {
                    id: workspaceId,
                    name: input.businessName,
                    slug,
                    firestoreWorkspaceId: workspaceId,
                    ownerUserId: owner.id,
                },
            });
            await tx.membership.create({
                data: {
                    tenantId: tenant.id,
                    userId: owner.id,
                    role: 'ADMIN',
                    isActive: true,
                    joinedAt: new Date(),
                },
            });
            // Mesmo critério do primeiro login: workspace em 'trial' já dá acesso ao produto.
            await tx.entitlement.create({
                data: { tenantId: tenant.id, isActive: true, plan: input.plan, features: '{}' },
            });
            await tx.professionalProfile.create({
                data: { tenantId: tenant.id, userId: owner.id, displayName: input.ownerName },
            });
            return { id: tenant.id, slug };
        });
    }

    private async rollback(
        account: FirebaseAccount,
        workspaceId: string | null,
        userDocCreated: boolean,
    ): Promise<void> {
        if (userDocCreated) {
            await this.firestore.deleteUserDoc(account.uid).catch(() => undefined);
        }
        if (workspaceId) {
            await this.firestore.deleteWorkspace(workspaceId).catch(() => undefined);
        }
        await discardCreatedAccount(account);
    }
}
