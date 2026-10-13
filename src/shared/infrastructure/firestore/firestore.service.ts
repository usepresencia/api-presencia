/**
 * Cliente Firestore tipado: leitura dos dados do serviço de pagamento e escrita do
 * provisionamento de clientes pela plataforma.
 * Reutiliza o app Firebase Admin já inicializado — sem novas credenciais.
 * @module shared/infrastructure/firestore
 */
import { Injectable } from '@nestjs/common';
import { firebaseFirestore } from '@/shared/infrastructure/auth/firebase.config';

export interface FirestoreUser {
    phone?: string;
    workspaceId?: string;
    activationStatus: string;
    membershipRole?: 'ADMIN' | 'RECEPTION';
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
    planId: 'essential' | 'pro' | 'studio' | 'ouvidoria';
    createdAt: string;
    sourcePaymentId?: string;
    onboarding?: {
        businessName?: string;
        niche?: string;
    };
}

export interface NewWorkspace {
    ownerId: string;
    status: 'trial' | 'active';
    planId: FirestoreWorkspace['planId'];
    createdAt: string;
    onboarding: { businessName: string };
}

/** Código gRPC ALREADY_EXISTS devolvido por `DocumentReference.create`. */
const ALREADY_EXISTS = 6;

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
     * Lista todos os documentos de `workspaces` no Firestore.
     */
    async listWorkspaces(): Promise<Array<{ id: string } & FirestoreWorkspace>> {
        const snap = await this.db.collection('workspaces').get();
        return snap.docs.map(d => ({ id: d.id, ...(d.data() as FirestoreWorkspace) }));
    }

    /** Cria `workspaces/{id}` com id gerado pelo Firestore e devolve o id. */
    async createWorkspace(data: NewWorkspace): Promise<string> {
        const ref = this.db.collection('workspaces').doc();
        await ref.set(data);
        return ref.id;
    }

    async deleteWorkspace(workspaceId: string): Promise<void> {
        await this.db.collection('workspaces').doc(workspaceId).delete();
    }

    /**
     * Cria `users/{uid}` já ativado, só se ainda não existe (nunca sobrescreve o
     * workspace de quem já tem conta). Devolve true quando criou.
     */
    async createUserDocIfMissing(
        uid: string,
        data: { workspaceId: string; phone?: string },
    ): Promise<boolean> {
        try {
            await this.db
                .collection('users')
                .doc(uid)
                .create({
                    activationStatus: 'completed',
                    workspaceId: data.workspaceId,
                    ...(data.phone ? { phone: data.phone } : {}),
                });
            return true;
        } catch (err) {
            if ((err as { code?: unknown }).code === ALREADY_EXISTS) return false;
            throw err;
        }
    }

    async deleteUserDoc(uid: string): Promise<void> {
        await this.db.collection('users').doc(uid).delete();
    }
}
