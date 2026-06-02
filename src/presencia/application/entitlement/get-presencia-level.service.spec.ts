import { GetPresenciaLevelService } from './get-presencia-level.service';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('GetPresenciaLevelService', () => {
    let service: GetPresenciaLevelService;
    let mockPort: any;

    beforeEach(() => {
        mockPort = {
            getPresenciaLevel: vi.fn(),
        };

        service = new GetPresenciaLevelService(mockPort);
    });

    describe('getPresenciaLevel', () => {
        it('retorna 1 para level text-only', async () => {
            mockPort.getPresenciaLevel.mockResolvedValue(1);
            const result = await service.getPresenciaLevel('tenant-1');
            expect(result).toBe(1);
        });

        it('retorna 2 para level multimodal', async () => {
            mockPort.getPresenciaLevel.mockResolvedValue(2);
            const result = await service.getPresenciaLevel('tenant-1');
            expect(result).toBe(2);
        });

        it('chama o port com tenantId correto', async () => {
            mockPort.getPresenciaLevel.mockResolvedValue(1);
            await service.getPresenciaLevel('my-tenant');
            expect(mockPort.getPresenciaLevel).toHaveBeenCalledWith('my-tenant');
        });

        it('propaga erros do port', async () => {
            mockPort.getPresenciaLevel.mockRejectedValue(new Error('Port error'));
            await expect(service.getPresenciaLevel('tenant-1')).rejects.toThrow('Port error');
        });
    });
});
