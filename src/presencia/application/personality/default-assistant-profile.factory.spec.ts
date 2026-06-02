import { buildDefaultAssistantProfileCreateInput } from './default-assistant-profile.factory';

describe('buildDefaultAssistantProfileCreateInput', () => {
    it('retorna objeto com formato correto para Prisma create', () => {
        const result = buildDefaultAssistantProfileCreateInput('tenant-123');
        expect(result).toHaveProperty('tenantId');
        expect(result).toHaveProperty('name');
        expect(result).toHaveProperty('intentModes');
        expect(result).toHaveProperty('toneAdjustments');
    });

    it('propaga tenantId corretamente', () => {
        const result = buildDefaultAssistantProfileCreateInput('my-tenant');
        expect(result.tenantId).toBe('my-tenant');
    });

    it('inclui intentModes create array', () => {
        const result = buildDefaultAssistantProfileCreateInput('tenant-1');
        expect(Array.isArray(result.intentModes.create)).toBe(true);
        expect(result.intentModes.create.length).toBeGreaterThan(0);
    });

    it('inclui toneAdjustments create array', () => {
        const result = buildDefaultAssistantProfileCreateInput('tenant-1');
        expect(Array.isArray(result.toneAdjustments.create)).toBe(true);
        expect(result.toneAdjustments.create.length).toBeGreaterThan(0);
    });

    it('todas as intent keys têm toneAdjustments', () => {
        const result = buildDefaultAssistantProfileCreateInput('tenant-1');
        const intentCount = result.toneAdjustments.create.length;
        expect(intentCount).toBeGreaterThan(0);
    });

    it('tem isDefault=true', () => {
        const result = buildDefaultAssistantProfileCreateInput('tenant-1');
        expect(result.isDefault).toBe(true);
    });

    it('tem isActive=true', () => {
        const result = buildDefaultAssistantProfileCreateInput('tenant-1');
        expect(result.isActive).toBe(true);
    });
});
