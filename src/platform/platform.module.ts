import { Module } from '@nestjs/common';
import { AuthModule } from '@/shared/presentation/auth/auth.module';
import { TenantsModule } from '@/shared/presentation/tenants/tenants.module';
import { PlatformStaffGuard } from '@/shared/infrastructure/auth/platform-staff.guard';
import { FirestoreModule } from '@/shared/infrastructure/firestore/firestore.module';
import { PlatformController } from './platform.controller';
import { KontalProvisioningClient } from './application/kontal-provisioning.client';
import { ProvisionTenantService } from './application/provision-tenant.service';
import { PlatformMembersService } from './application/platform-members.service';
import { UpdateTenantService } from './application/update-tenant.service';

@Module({
    imports: [AuthModule, TenantsModule, FirestoreModule],
    controllers: [PlatformController],
    providers: [
        PlatformStaffGuard,
        KontalProvisioningClient,
        ProvisionTenantService,
        PlatformMembersService,
        UpdateTenantService,
    ],
})
export class PlatformModule {}
