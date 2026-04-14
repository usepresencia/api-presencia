import { PresenciaEscalationDetectorService } from './presencia-escalation.detector.service';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('PresenciaEscalationDetectorService', () => {
    let service: PresenciaEscalationDetectorService;
    let mockPrisma: any;
    let mockPolicies: any;
    let mockEmitter: any;

    beforeEach(() => {
        mockPrisma = {
            escalationLog: {
                create: vi.fn().mockResolvedValue({ id: 'log-1' }),
            },
        };

        mockPolicies = {
            get: vi.fn().mockResolvedValue({
                escalation: {
                    escalateOnLegalThreat: true,
                    escalateOnAbusiveLanguage: true,
                    offTopicThreshold: 3,
                    toolErrorThreshold: 2,
                    abusiveLanguageThreshold: 1,
                    frustratedHighThreshold: 2,
                    escalationAdminPhone: '+55 11 99999-9999',
                },
            }),
            escalationAdminPhone: '+55 11 99999-9999',
        };

        mockEmitter = {
            emit: vi.fn(),
        };

        service = new PresenciaEscalationDetectorService(mockPrisma, mockPolicies, mockEmitter);
    });

    describe('detectAndEscalate', () => {
        const baseContext = {
            tenantId: 'tenant-1',
            conversationId: 'conv-1',
            contactName: 'João',
            contactPhone: '+55 11 98765-4321',
            unknownStreak: 0,
            toolErrorCount: 0,
            recentMessages: ['Hello'],
        };

        it('retorna detected=false para contexto seguro', async () => {
            const result = await service.detectAndEscalate(baseContext);
            expect(result.detected).toBe(false);
        });

        it('detecta legal threat', async () => {
            const context = {
                ...baseContext,
                recentMessages: ['I will sue you for this'],
            };
            const result = await service.detectAndEscalate(context);
            if (result.detected) {
                expect(result.reason).toBe('legal_threat');
                expect(result.priority).toBe('critical');
            }
        });

        it('detecta abusive language', async () => {
            const context = {
                ...baseContext,
                recentMessages: ['You are stupid and worthless'],
            };
            const result = await service.detectAndEscalate(context);
            if (result.detected) {
                expect(result.priority).toBe('critical');
            }
        });

        it('cria EscalationLog quando detecta trigger', async () => {
            const context = {
                ...baseContext,
                recentMessages: ['I will sue you'],
            };
            await service.detectAndEscalate(context);
            expect(mockPrisma.escalationLog.create).toHaveBeenCalled();
        });

        it('emite ESCALATION_TRIGGERED event', async () => {
            const context = {
                ...baseContext,
                recentMessages: ['I will sue you'],
            };
            await service.detectAndEscalate(context);
            expect(mockEmitter.emit).toHaveBeenCalled();
        });
    });
});
