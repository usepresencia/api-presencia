import { Module } from '@nestjs/common';
import { AuthModule } from '@/shared/presentation/auth/auth.module';
import { TenantsModule } from '@/shared/presentation/tenants/tenants.module';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { PlatformController } from './platform.controller';

@Module({
    imports: [AuthModule, TenantsModule],
    controllers: [PlatformController],
    providers: [PlatformAccessGuard],
})
export class PlatformModule {}
