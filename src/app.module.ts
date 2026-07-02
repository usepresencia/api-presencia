import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { parseEnv } from '@/shared/config/env.schema';
import { PrismaModule } from '@/shared/infrastructure/persistence/prisma.module';
import { RedisModule } from '@/shared/infrastructure/cache/redis.module';
import { AgendaPersistenceModule } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { AuthModule } from '@/shared/presentation/auth/auth.module';
import { AvailabilityModule } from '@/shared/application/availability/availability.module';
import { UsersModule } from '@/shared/presentation/users/users.module';
import { TenantsModule } from '@/shared/presentation/tenants/tenants.module';
import { ClientModule } from '@/client/presentation/client.module';
import { ProfessionalModule } from '@/professional/presentation/professional.module';
import { PresenciaModule } from '@/presencia/presencia.module';
import { PlatformModule } from '@/platform/platform.module';
import { CalendarIntegrationModule } from '@/integrations/calendar/calendar-integration.module';
import { EmailIntegrationModule } from '@/integrations/email/email-integration.module';
import { AppController } from '@/shared/presentation/app/app.controller';
import { AppService } from '@/shared/presentation/app/app.service';

@Module({
    imports: [
        ConfigModule.forRoot({
            isGlobal: true,
            load: [() => parseEnv(process.env)],
        }),
        PrismaModule,
        RedisModule,
        AgendaPersistenceModule,
        AuthModule,
        AvailabilityModule,
        UsersModule,
        TenantsModule,
        ClientModule,
        ProfessionalModule,
        PresenciaModule,
        PlatformModule,
        CalendarIntegrationModule,
        EmailIntegrationModule,
    ],
    controllers: [AppController],
    providers: [AppService],
})
export class AppModule {}
