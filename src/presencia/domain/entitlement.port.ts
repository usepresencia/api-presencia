/**
 * Port for resolving Presencia level (1 = text only, 2 = multimodal) from tenant entitlement.
 */
export type PresenciaLevel = 1 | 2;

export interface IGetPresenciaLevelPort {
    getPresenciaLevel(tenantId: string): Promise<PresenciaLevel>;
}
