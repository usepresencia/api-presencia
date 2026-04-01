/**
 * Módulo global de acesso ao Firestore.
 * Exporta FirestoreService para uso em qualquer módulo que o importe.
 * @module shared/infrastructure/firestore
 */
import { Module } from '@nestjs/common';
import { FirestoreService } from './firestore.service';

@Module({
    providers: [FirestoreService],
    exports: [FirestoreService],
})
export class FirestoreModule {}
