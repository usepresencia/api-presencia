import * as admin from 'firebase-admin';
import type { Logger } from '@nestjs/common';

export interface FirebaseCredential {
    projectId: string;
    clientEmail: string;
    privateKey: string;
}

/**
 * Inicializa o Firebase Admin com as credenciais fornecidas.
 * Chamado pelo AuthModule com config validado (Env). Não usa process.env.
 * @module shared/infrastructure/auth
 * @author Agendaflow <@agendaflow.com.br>
 */
export function initializeFirebase(credential: FirebaseCredential, logger?: Logger): typeof admin {
    if (!admin.apps.length) {
        if (logger) {
            logger.log(`[Firebase] Initializing with project: ${credential.projectId}`);
        }
        admin.initializeApp({
            credential: admin.credential.cert(credential as admin.ServiceAccount),
        });
        if (logger) {
            logger.log('[Firebase] Initialized successfully');
        }
    }
    return admin;
}

export function firebaseAuth(): admin.auth.Auth {
    return admin.auth();
}

export function firebaseFirestore(): admin.firestore.Firestore {
    return admin.firestore();
}
