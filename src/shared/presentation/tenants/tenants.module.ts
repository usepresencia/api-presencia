import { Module } from '@nestjs/common';
import { TenantsController } from '@/shared/presentation/tenants/tenants.controller';
import { TenantsService } from '@/shared/application/tenants/tenants.service';
import { MembershipsService } from '@/shared/application/tenants/memberships.service';
import { AdminRoleGuard } from '@/shared/infrastructure/auth/admin-role.guard';
import { PresenciaModule } from '@/presencia/presencia.module';

@Module({
    imports: [PresenciaModule],
    controllers: [TenantsController],
    providers: [TenantsService, MembershipsService, AdminRoleGuard],
    exports: [TenantsService, MembershipsService],
})
export class TenantsModule {}
