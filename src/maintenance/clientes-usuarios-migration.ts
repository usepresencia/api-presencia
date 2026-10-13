/**
 * Migração única de Clientes e Usuários. Roda no container da API:
 *
 *   node dist/maintenance/clientes-usuarios-migration.js <passo> [--apply] [--ids=a,b]
 *
 * Passos: slugs | pending-workspaces | support-cleanup | staff-backfill.
 * Sem --apply, só lista o que faria. `pending-workspaces --apply` exige --ids
 * com os workspaces aprovados.
 * @module maintenance
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { MembershipsService } from '@/shared/application/tenants/memberships.service';
import {
    firebaseAuth,
    firebaseFirestore,
    initializeFirebase,
} from '@/shared/infrastructure/auth/firebase.config';
import { normalizePrivateKeyPem } from '@/shared/infrastructure/auth/firebase-init.service';
import {
    isStaffRole,
    planAdminPendingWorkspaces,
    planSlugBackfill,
    planWorkspaceRemoval,
} from './clientes-usuarios-migration.plan';

type Step = 'slugs' | 'pending-workspaces' | 'support-cleanup' | 'staff-backfill';
const STEPS: Step[] = ['slugs', 'pending-workspaces', 'support-cleanup', 'staff-backfill'];

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value) throw new Error(`${name} é obrigatório`);
    return value;
}

async function slugs(prisma: PrismaClient, apply: boolean): Promise<void> {
    const tenants = await prisma.tenant.findMany({
        select: { id: true, name: true, slug: true, isSandbox: true },
        orderBy: { createdAt: 'asc' },
    });
    const plan = planSlugBackfill(tenants);
    plan.forEach(p => console.log(`${p.id}  ${p.name}  ->  ${p.slug}`));
    console.log(`${plan.length} tenant(s) sem slug`);
    if (!apply) return;
    for (const p of plan) {
        await prisma.tenant.update({ where: { id: p.id }, data: { slug: p.slug } });
    }
    console.log('Slugs gravados.');
}

async function pendingWorkspaces(prisma: PrismaClient, apply: boolean, ids: string[]) {
    const snap = await firebaseFirestore().collection('workspaces').get();
    const workspaces = snap.docs.map(d => ({
        id: d.id,
        ...(d.data() as {
            ownerId: string;
            onboarding?: { businessName?: string };
            createdAt?: string;
        }),
    }));
    const tenants = await prisma.tenant.findMany({ select: { firestoreWorkspaceId: true } });
    const known = new Set(
        tenants.map(t => t.firestoreWorkspaceId).filter((id): id is string => id !== null),
    );
    const plan = planAdminPendingWorkspaces(workspaces, known);
    for (const p of plan) {
        const email = await firebaseAuth()
            .getUser(p.id)
            .then(u => u.email ?? '')
            .catch(() => '(sem conta)');
        const pgUser = await prisma.user.findUnique({
            where: { firebaseUid: p.id },
            include: { memberships: { where: { isActive: true }, select: { tenantId: true } } },
        });
        const usage = pgUser
            ? `usuário no Postgres, ${pgUser.memberships.length} vínculo(s): conta mantida`
            : 'sem usuário no Postgres';
        console.log(`${p.id}  ${p.businessName}  ${email}  ${p.createdAt ?? ''}  ${usage}`);
    }
    console.log(`${plan.length} workspace(s) pendente(s) criados pelo admin`);
    if (!apply) return;

    const approved = plan.filter(p => ids.includes(p.id));
    if (approved.length === 0) {
        console.log('Nada aprovado: passe --ids=<id1,id2> com os workspaces a remover.');
        return;
    }
    for (const p of approved) {
        const pgUser = await prisma.user.findUnique({ where: { firebaseUid: p.id } });
        const userDoc = await firebaseFirestore().collection('users').doc(p.id).get();
        const removal = planWorkspaceRemoval({
            workspaceId: p.id,
            hasPostgresUser: pgUser !== null,
            userDocWorkspaceId: userDoc.exists
                ? ((userDoc.data()?.workspaceId as string | undefined) ?? null)
                : null,
        });
        await firebaseFirestore().collection('workspaces').doc(p.id).delete();
        if (removal.deleteUserDoc) {
            await firebaseFirestore().collection('users').doc(p.id).delete();
        }
        if (removal.deleteAccount) {
            await firebaseAuth()
                .deleteUser(p.id)
                .catch(() => undefined);
        }
        console.log(
            `Removido: ${p.id}${removal.deleteAccount ? '' : ' (conta e users/{uid} mantidos)'}`,
        );
    }
}

async function supportCleanup(prisma: PrismaClient, apply: boolean): Promise<void> {
    const rows = await prisma.membership.findMany({
        where: {
            role: 'SUPPORT',
            user: { platformAccess: { role: { in: ['INTERNAL_BILLING', 'COPYWRITE'] } } },
        },
        select: { tenantId: true, user: { select: { id: true, email: true } } },
    });
    rows.forEach(r => console.log(`${r.user.email}  tenant ${r.tenantId}`));
    console.log(`${rows.length} vínculo(s) SUPPORT de Billing e Redator`);
    if (!apply) return;
    const userIds = [...new Set(rows.map(r => r.user.id))];
    const { count } = await prisma.membership.deleteMany({
        where: { role: 'SUPPORT', userId: { in: userIds } },
    });
    console.log(`${count} vínculo(s) removido(s).`);
}

async function staffBackfill(prisma: PrismaClient, apply: boolean): Promise<void> {
    const memberships = new MembershipsService(prisma as never);
    let pageToken: string | undefined;
    let found = 0;
    do {
        const page = await firebaseAuth().listUsers(1000, pageToken);
        for (const u of page.users) {
            const role = u.customClaims?.['platformRole'];
            if (!isStaffRole(role) || !u.email) continue;
            const existing = await prisma.user.findUnique({
                where: { firebaseUid: u.uid },
                include: { platformAccess: true },
            });
            if (existing?.platformAccess) continue;
            found++;
            console.log(
                `${u.email}  ${String(role)}  ${existing ? 'sem PlatformAccess' : 'sem usuário'}`,
            );
            if (!apply) continue;
            const user =
                existing ??
                (await prisma.user.create({
                    data: {
                        firebaseUid: u.uid,
                        email: u.email,
                        name: u.displayName ?? u.email.split('@')[0],
                        phone: u.phoneNumber ?? null,
                        isFounder: false,
                    },
                }));
            await prisma.platformAccess.create({
                data: { userId: user.id, role: role as 'INTERNAL_ADMIN' | 'INTERNAL_SUPPORT' },
            });
            await memberships.syncSupportForUser(user.id);
        }
        pageToken = page.pageToken;
    } while (pageToken);
    console.log(`${found} pessoa(s) da equipe para completar`);
}

async function main(): Promise<void> {
    const [stepArg, ...flags] = process.argv.slice(2);
    if (!STEPS.includes(stepArg as Step)) {
        throw new Error(`Passo inválido. Use: ${STEPS.join(' | ')}`);
    }
    const step = stepArg as Step;
    const apply = flags.includes('--apply');
    const ids = (flags.find(f => f.startsWith('--ids='))?.slice('--ids='.length) ?? '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

    initializeFirebase({
        projectId: requireEnv('FIREBASE_PROJECT_ID'),
        clientEmail: requireEnv('FIREBASE_CLIENT_EMAIL'),
        privateKey: normalizePrivateKeyPem(requireEnv('FIREBASE_PRIVATE_KEY')),
    });
    const prisma = new PrismaClient({
        adapter: new PrismaPg(new Pool({ connectionString: requireEnv('DATABASE_URL') })),
    });

    console.log(`Passo: ${step}  ${apply ? '(APLICANDO)' : '(simulação)'}`);
    try {
        if (step === 'slugs') await slugs(prisma, apply);
        if (step === 'pending-workspaces') await pendingWorkspaces(prisma, apply, ids);
        if (step === 'support-cleanup') await supportCleanup(prisma, apply);
        if (step === 'staff-backfill') await staffBackfill(prisma, apply);
    } finally {
        await prisma.$disconnect();
    }
}

main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
});
