/**
 * Usuários dos clientes (membros dos tenants) gerenciados pelo admin: lista
 * geral, adicionar (criando a conta quando o e-mail não tem uma), trocar papel
 * e remover (soft delete). Vínculos SUPPORT da equipe interna ficam de fora.
 * @module platform/application
 */
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Membership, Prisma, Tenant, User } from '@prisma/client';
import { CodedHttpException, ErrorCode } from '@/shared/domain/errors/error-codes';
import { FirestoreService } from '@/shared/infrastructure/firestore/firestore.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import {
    discardCreatedAccount,
    ensureFirebaseAccount,
    markAccountActivated,
    sendActivationEmail,
} from './firebase-accounts';
import { assertNoPendingPurchase } from './pending-purchase';

export const ASSIGNABLE_ROLES = ['ADMIN', 'RECEPTION', 'PROFESSIONAL'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export interface PlatformMemberDto {
    tenantId: string;
    tenantName: string;
    tenantSlug: string | null;
    userId: string;
    firebaseUid: string;
    name: string;
    email: string;
    phone: string | null;
    role: AssignableRole;
    joinedAt: string | null;
}

export interface MemberListQuery {
    tenantId?: string;
    role?: AssignableRole;
    q?: string;
    page?: number;
    pageSize?: number;
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;
const MEMBER_INCLUDE = { user: true, tenant: true } as const;

type MemberRow = Membership & { user: User; tenant: Tenant };

function isAssignable(role: string): role is AssignableRole {
    return (ASSIGNABLE_ROLES as readonly string[]).includes(role);
}

function toDto(m: MemberRow): PlatformMemberDto {
    return {
        tenantId: m.tenantId,
        tenantName: m.tenant.name,
        tenantSlug: m.tenant.slug,
        userId: m.userId,
        firebaseUid: m.user.firebaseUid,
        name: m.user.name,
        email: m.user.email,
        phone: m.user.phone,
        role: m.role as AssignableRole,
        joinedAt: (m.joinedAt ?? m.createdAt)?.toISOString() ?? null,
    };
}

@Injectable()
export class PlatformMembersService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly firestore: FirestoreService,
        private readonly config: ConfigService,
    ) {}

    async list(query: MemberListQuery) {
        const page = Math.max(1, query.page ?? 1);
        const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE));
        const q = query.q?.trim();
        const where: Prisma.MembershipWhereInput = {
            isActive: true,
            role: query.role ?? { in: [...ASSIGNABLE_ROLES] },
            ...(query.tenantId ? { tenantId: query.tenantId } : {}),
            ...(q
                ? {
                      user: {
                          OR: [
                              { name: { contains: q, mode: 'insensitive' } },
                              { email: { contains: q, mode: 'insensitive' } },
                          ],
                      },
                  }
                : {}),
        };

        const [rows, total] = await this.prisma.$transaction([
            this.prisma.membership.findMany({
                where,
                include: MEMBER_INCLUDE,
                // joinedAt é nulo para donos vindos da compra: desempate estável para a paginação.
                orderBy: [
                    { joinedAt: { sort: 'desc', nulls: 'last' } },
                    { createdAt: 'desc' },
                    { tenantId: 'asc' },
                    { userId: 'asc' },
                ],
                skip: (page - 1) * pageSize,
                take: pageSize,
            }),
            this.prisma.membership.count({ where }),
        ]);

        return { items: rows.map(toDto), total, page, pageSize };
    }

    async add(tenantId: string, input: { name: string; email: string; role: AssignableRole }) {
        const tenant = await this.prisma.tenant.findUnique({
            where: { id: tenantId },
            select: { id: true, firestoreWorkspaceId: true },
        });
        if (!tenant) {
            throw new CodedHttpException(
                HttpStatus.NOT_FOUND,
                ErrorCode.TENANT_NOT_FOUND,
                'Cliente não encontrado',
            );
        }

        const email = input.email.trim().toLowerCase();
        const account = await ensureFirebaseAccount({ email, name: input.name });
        if (!account.created) {
            await assertNoPendingPurchase(this.firestore, this.prisma, account.uid);
        }
        let userDocCreated = false;
        let member: MemberRow;
        try {
            userDocCreated = await this.firestore.createUserDocIfMissing(account.uid, {
                workspaceId: tenant.firestoreWorkspaceId ?? tenant.id,
            });
            if (account.created) await markAccountActivated(account.uid);
            member = await this.prisma.$transaction(tx =>
                this.saveMembership(tx, tenantId, account.uid, email, input),
            );
        } catch (err) {
            if (userDocCreated) {
                await this.firestore.deleteUserDoc(account.uid).catch(() => undefined);
            }
            await discardCreatedAccount(account);
            throw err;
        }

        const activationEmailSent = account.created
            ? await sendActivationEmail(this.config.get<string>('FIREBASE_WEB_API_KEY'), email)
            : false;

        return { member: toDto(member), accountCreated: account.created, activationEmailSent };
    }

    async changeRole(tenantId: string, userId: string, role: AssignableRole) {
        return this.prisma.$transaction(async tx => {
            const current = await this.findActiveMember(tx, tenantId, userId);
            if (current.role === 'ADMIN' && role !== 'ADMIN') {
                await this.assertNotLastAdmin(tx, tenantId);
            }
            const updated = await tx.membership.update({
                where: { tenantId_userId: { tenantId, userId } },
                data: { role },
                include: MEMBER_INCLUDE,
            });
            return toDto(updated);
        });
    }

    async remove(tenantId: string, userId: string): Promise<void> {
        await this.prisma.$transaction(async tx => {
            const current = await this.findActiveMember(tx, tenantId, userId);
            if (current.role === 'ADMIN') await this.assertNotLastAdmin(tx, tenantId);
            await tx.membership.update({
                where: { tenantId_userId: { tenantId, userId } },
                data: { isActive: false },
            });
        });
    }

    private async saveMembership(
        tx: Prisma.TransactionClient,
        tenantId: string,
        firebaseUid: string,
        email: string,
        input: { name: string; role: AssignableRole },
    ): Promise<MemberRow> {
        const user = await tx.user.upsert({
            where: { firebaseUid },
            create: { firebaseUid, email, name: input.name, isFounder: false },
            update: {},
        });
        const key = { tenantId_userId: { tenantId, userId: user.id } };
        const existing = await tx.membership.findUnique({ where: key });

        if (existing?.isActive && existing.role !== 'SUPPORT') {
            throw new CodedHttpException(
                HttpStatus.CONFLICT,
                ErrorCode.MEMBER_ALREADY_EXISTS,
                'Usuário já é membro deste cliente',
            );
        }

        // Vínculo inativo é reativado; SUPPORT (equipe interna) vira membro de verdade.
        const member = existing
            ? await tx.membership.update({
                  where: key,
                  data: { role: input.role, isActive: true, joinedAt: new Date() },
                  include: MEMBER_INCLUDE,
              })
            : await tx.membership.create({
                  data: {
                      tenantId,
                      userId: user.id,
                      role: input.role,
                      isActive: true,
                      invitedAt: new Date(),
                      joinedAt: new Date(),
                  },
                  include: MEMBER_INCLUDE,
              });

        await tx.professionalProfile.upsert({
            where: { tenantId_userId: { tenantId, userId: user.id } },
            create: { tenantId, userId: user.id, displayName: user.name },
            // Quem era suporte vira profissional visível para o cliente.
            update: existing?.role === 'SUPPORT' ? { isPlatformSupport: false } : {},
        });

        return member;
    }

    private async findActiveMember(
        tx: Prisma.TransactionClient,
        tenantId: string,
        userId: string,
    ): Promise<Membership> {
        const member = await tx.membership.findUnique({
            where: { tenantId_userId: { tenantId, userId } },
        });
        if (!member || !member.isActive || !isAssignable(member.role)) {
            throw new CodedHttpException(
                HttpStatus.NOT_FOUND,
                ErrorCode.MEMBER_NOT_FOUND,
                'Usuário não encontrado neste cliente',
            );
        }
        return member;
    }

    private async assertNotLastAdmin(tx: Prisma.TransactionClient, tenantId: string) {
        const admins = await tx.membership.count({
            where: { tenantId, role: 'ADMIN', isActive: true },
        });
        if (admins <= 1) {
            throw new CodedHttpException(
                HttpStatus.UNPROCESSABLE_ENTITY,
                ErrorCode.LAST_ADMIN,
                'O cliente precisa de pelo menos um administrador',
            );
        }
    }
}
