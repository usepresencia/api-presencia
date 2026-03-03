import { Inject, Injectable } from '@nestjs/common';
import type { IGetPresenciaLevelPort, PresenciaLevel } from '../../domain/entitlement.port';

export type { PresenciaLevel } from '../../domain/entitlement.port';

const GET_PRESENCIA_LEVEL_PORT = Symbol('IGetPresenciaLevelPort');

@Injectable()
export class GetPresenciaLevelService {
    constructor(
        @Inject(GET_PRESENCIA_LEVEL_PORT)
        private readonly port: IGetPresenciaLevelPort,
    ) {}

    /**
     * Resolves Presencia level (1 = text only, 2 = multimodal) for the tenant from entitlement/plan.
     * @param tenantId - Tenant identifier
     * @returns 1 or 2
     */
    async getPresenciaLevel(tenantId: string): Promise<PresenciaLevel> {
        return this.port.getPresenciaLevel(tenantId);
    }
}

export { GET_PRESENCIA_LEVEL_PORT };
