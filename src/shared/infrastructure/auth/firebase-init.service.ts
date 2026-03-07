import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { initializeFirebase } from './firebase.config';

/**
 * Inicializa o Firebase Admin ao subir o AuthModule usando config validado (Zod).
 * @module shared/infrastructure/auth
 * @author Agendaflow <@agendaflow.com.br>
 */
@Injectable()
export class FirebaseInitService implements OnModuleInit {
    private readonly logger = new Logger(FirebaseInitService.name);

    constructor(private readonly config: ConfigService) {}

    onModuleInit(): void {
        const projectId = this.config.get<string>('FIREBASE_PROJECT_ID');
        const clientEmail = this.config.get<string>('FIREBASE_CLIENT_EMAIL');
        const privateKey = this.config.get<string>('FIREBASE_PRIVATE_KEY');
        if (!projectId || !clientEmail || !privateKey) {
            this.logger.warn('Firebase credentials not set; auth will fail.');
            return;
        }
        initializeFirebase({ projectId, clientEmail, privateKey }, this.logger);
    }
}
