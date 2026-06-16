import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { TenantProvisionedEvent } from '@/shared/domain/events/tenant-provisioned.event';
import { EnsureDefaultAssistantProfileService } from './ensure-default-assistant-profile.service';
import { PresenciaPoliciesService } from '../presencia-policies.service';

@Injectable()
export class TenantProvisionedListener {
    private readonly logger = new Logger(TenantProvisionedListener.name);

    constructor(
        private readonly ensureDefaultProfileService: EnsureDefaultAssistantProfileService,
        private readonly policiesService: PresenciaPoliciesService,
    ) {}

    @OnEvent('tenant.provisioned')
    async handleTenantProvisioned(event: TenantProvisionedEvent) {
        this.logger.log(
            `[TenantProvisionedListener] Recebido evento tenant.provisioned para o tenant ${event.tenantId}. Nicho: ${event.niche ?? 'Nenhum'}`,
        );

        // Perfil do assistente e política de Presencia são provisionados de forma
        // independente — a falha de um não deve bloquear o outro.
        try {
            await this.ensureDefaultProfileService.ensureDefaultProfileForTenant(
                event.tenantId,
                event.niche,
            );
        } catch (error) {
            const err = error as Error;
            this.logger.error(
                `[TenantProvisionedListener] Falha ao provisionar AssistantProfile para o tenant ${event.tenantId}: ${err.message}`,
                err.stack,
            );
        }

        try {
            await this.policiesService.ensureDefault(event.tenantId);
        } catch (error) {
            const err = error as Error;
            this.logger.error(
                `[TenantProvisionedListener] Falha ao provisionar política de Presencia para o tenant ${event.tenantId}: ${err.message}`,
                err.stack,
            );
        }
    }
}
