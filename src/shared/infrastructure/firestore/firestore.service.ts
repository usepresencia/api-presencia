/**
 * Cliente Firestore tipado para leitura de dados do serviço externo de pagamento.
 * Reutiliza o app Firebase Admin já inicializado — sem novas credenciais.
 * @module shared/infrastructure/firestore
 */
import { Injectable } from '@nestjs/common';
import { firebaseFirestore } from '@/shared/infrastructure/auth/firebase.config';

export interface FirestoreUser {
    phone?: string;
    workspaceId?: string;
    activationStatus: string;
    address?: {
        cep?: string;
        street?: string;
        number?: string;
        complement?: string;
        neighborhood?: string;
        city?: string;
        state?: string;
    };
}

export interface FirestoreWorkspace {
    ownerId: string;
    status: string;
    planId: 'essential' | 'pro' | 'studio';
    onboarding?: {
        businessName?: string;
        niche?: string;
    };
}

export type RedeemClaimCodeResult =
    | { ok: true; uid: string }
    | { ok: false; reason: 'not_found' | 'already_used' | 'expired' };

@Injectable()
export class FirestoreService {
    private get db() {
        return firebaseFirestore();
    }

    /**
     * Lê o documento `users/{uid}` no Firestore.
     * Retorna null se o documento não existir.
     */
    async getFirestoreUser(uid: string): Promise<FirestoreUser | null> {
        const doc = await this.db.collection('users').doc(uid).get();
        if (!doc.exists) return null;
        return doc.data() as FirestoreUser;
    }

    /**
     * Lê o documento `workspaces/{workspaceId}` no Firestore.
     * Retorna null se o documento não existir.
     */
    async getWorkspaceById(workspaceId: string): Promise<FirestoreWorkspace | null> {
        const doc = await this.db.collection('workspaces').doc(workspaceId).get();
        if (!doc.exists) return null;
        return doc.data() as FirestoreWorkspace;
    }

    /**
     * Resgata um code de claim de uso único numa transação atômica.
     * Marca `usedAt` para impedir replay; rejeita codes inexistentes,
     * já usados ou expirados. Espelha a técnica anti-replay do payments
     * (signInAfterPayment).
     */
    async redeemClaimCode(code: string): Promise<RedeemClaimCodeResult> {
        return this.db.runTransaction<RedeemClaimCodeResult>(async t => {
            const ref = this.db.collection('claim_codes').doc(code);
            const doc = await t.get(ref);

            if (!doc.exists) return { ok: false, reason: 'not_found' } as const;
            const data = doc.data() as { uid: string; expiresAt: string; usedAt: string | null };

            if (data.usedAt) return { ok: false, reason: 'already_used' } as const;
            // Fail-closed: expiresAt ausente ou não-parseável é tratado como expirado.
            const expiresAtMs = new Date(data.expiresAt).getTime();
            if (!Number.isFinite(expiresAtMs) || expiresAtMs < Date.now()) {
                return { ok: false, reason: 'expired' } as const;
            }

            // Esta escrita também é a âncora de conflito da transação: o read-set
            // sobre `ref` é o que garante o uso único sob concorrência (o perdedor
            // de uma corrida re-executa, lê usedAt já setado e cai em already_used).
            t.update(ref, { usedAt: new Date().toISOString() });
            return { ok: true, uid: data.uid } as const;
        });
    }
}
