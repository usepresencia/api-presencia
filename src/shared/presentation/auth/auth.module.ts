import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from '@/shared/presentation/auth/auth.controller';
import { AuthService } from '@/shared/application/auth/auth.service';
import { ContactLinkerService } from '@/shared/application/contacts/contact-linker.service';
import { FirebaseAuthStrategy } from '@/shared/infrastructure/auth/firebase-auth.strategy';
import { FirebaseInitService } from '@/shared/infrastructure/auth/firebase-init.service';
import { FirestoreModule } from '@/shared/infrastructure/firestore/firestore.module';

@Module({
    imports: [PassportModule.register({ defaultStrategy: 'firebase' }), FirestoreModule],
    controllers: [AuthController],
    providers: [AuthService, ContactLinkerService, FirebaseAuthStrategy, FirebaseInitService],
    exports: [AuthService, ContactLinkerService],
})
export class AuthModule {}
