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
}
