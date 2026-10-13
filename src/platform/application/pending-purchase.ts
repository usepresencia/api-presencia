/**
 * Compra aguardando o primeiro acesso: `users/{uid}` aponta para um workspace do
 * pagamento que ainda não virou tenant. Se a plataforma vincular essa conta a
 * outro cliente antes, o primeiro login deixa de criar o tenant da compra (ele só
 * roda quando a pessoa não tem nenhum vínculo), e a compra fica parada.
 * @module platform/application
 */
import { HttpStatus } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { CodedHttpException, ErrorCode } from '@/shared/domain/errors/error-codes';
import type { FirestoreService } from '@/shared/infrastructure/firestore/firestore.service';

type FirestoreReader = Pick<FirestoreService, 'getFirestoreUser' | 'getWorkspaceById'>;

/** Devolve o id do workspace da compra pendente da conta, ou null. */
export async function findPendingPurchase(
    firestore: FirestoreReader,
    prisma: Pick<Prisma.TransactionClient, 'tenant'>,
    uid: string,
): Promise<string | null> {
    const fsUser = await firestore.getFirestoreUser(uid);
    const workspaceId = fsUser?.workspaceId;
    if (!workspaceId) return null;
    const workspace = await firestore.getWorkspaceById(workspaceId);
    if (!workspace) return null;
    const tenant = await prisma.tenant.findUnique({
        where: { firestoreWorkspaceId: workspaceId },
        select: { id: true },
    });
    return tenant ? null : workspaceId;
}

/** Recusa vincular uma conta existente que tem compra aguardando o primeiro acesso. */
export async function assertNoPendingPurchase(
    firestore: FirestoreReader,
    prisma: Pick<Prisma.TransactionClient, 'tenant'>,
    uid: string,
): Promise<void> {
    if (await findPendingPurchase(firestore, prisma, uid)) {
        throw new CodedHttpException(
            HttpStatus.CONFLICT,
            ErrorCode.PENDING_PURCHASE,
            'Este e-mail tem uma compra aguardando o primeiro acesso',
        );
    }
}
