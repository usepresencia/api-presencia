import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AppController } from '@/shared/presentation/app/app.controller';
import { AppService } from '@/shared/presentation/app/app.service';

describe('AppController', () => {
    let appController: AppController;
    let appService: AppService;
    let configService: any;

    beforeEach(() => {
        configService = {
            get: vi.fn().mockReturnValue('test'),
        };
        appService = new AppService(configService);
        appController = new AppController(appService, configService);
    });

    describe('getHealth', () => {
        it('should return health status', () => {
            const result = appController.getHealth();
            expect(result).toBeDefined();
            expect(result).toHaveProperty('status');
            expect(result).toHaveProperty('service');
            expect(result).toHaveProperty('version');
            expect(result.status).toBe('ok');
        });
    });

    describe('getPublicConfig', () => {
        it('should return public config', () => {
            const result = appController.getPublicConfig();
            expect(result).toHaveProperty('meta');
            expect(result.meta).toHaveProperty('appId');
            expect(result.meta).toHaveProperty('configId');
        });
    });
});
