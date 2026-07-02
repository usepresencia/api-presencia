import 'reflect-metadata';
import { ConversationMode } from '@prisma/client';
import {
    toAssistantProfileDto,
    toAssistantProfileListItemDto,
    toCreateData,
} from './assistant-profile-dto.mapper';

describe('assistant-profile-dto.mapper', () => {
    const mockProfile = {
        id: '1',
        tenantId: 'tenant-1',
        name: 'Marina',
        personaBackground: 'Receptionist',
        speakingStyle: 'formal',
        principles: ['honesty'],
        avoid: ['rudeness'],
        salesStrategy: 'gentle',
        tone: 'professional',
        isActive: true,
        isDefault: true,
        linguisticTraitsOpenings: ['Hi'],
        linguisticTraitsFillers: ['um'],
        linguisticTraitsEmpathyMarkers: ['I understand'],
        linguisticTraitsClarificationTactics: ['Could you clarify'],
        intentModes: [],
        toneAdjustments: [],
    };

    describe('toAssistantProfileDto', () => {
        it('mapeia campos básicos corretamente', () => {
            const result = toAssistantProfileDto(mockProfile as any);
            expect(result.name).toBe('Marina');
            expect(result.speakingStyle).toBe('formal');
            expect(result.isActive).toBe(true);
        });

        it('trata arrays vazios corretamente', () => {
            const result = toAssistantProfileDto(mockProfile as any);
            expect(result.principles).toEqual(['honesty']);
            expect(result.avoid).toEqual(['rudeness']);
        });

        it('mapeia toneAdjustmentsByIntent corretamente', () => {
            const result = toAssistantProfileDto(mockProfile as any);
            expect(typeof result.toneAdjustmentsByIntent).toBe('object');
        });
    });

    describe('toAssistantProfileListItemDto', () => {
        it('retorna apenas id, name, isDefault', () => {
            const result = toAssistantProfileListItemDto(mockProfile as any);
            expect(result).toHaveProperty('id');
            expect(result).toHaveProperty('name');
            expect(result).toHaveProperty('isDefault');
            expect(Object.keys(result)).toHaveLength(3);
        });

        it('mapeia campos corretamente', () => {
            const result = toAssistantProfileListItemDto(mockProfile as any);
            expect(result.id).toBe('1');
            expect(result.name).toBe('Marina');
            expect(result.isDefault).toBe(true);
        });
    });

    describe('toCreateData', () => {
        it('retorna dados para Prisma create', () => {
            const dto = {
                name: 'Marina',
                personaBackground: 'Receptionist',
                speakingStyle: 'formal',
                principles: ['honesty'],
                avoid: ['rudeness'],
                isActive: true,
            };
            const result = toCreateData(
                'tenant-1',
                'id-1',
                dto as any,
                true,
                ConversationMode.external,
            );
            expect(result).toHaveProperty('tenantId');
            expect(result).toHaveProperty('name');
            expect(result).toHaveProperty('isDefault');
        });

        it('propaga tenantId e id corretamente', () => {
            const dto = { name: 'Test', isActive: true } as any;
            const result = toCreateData('my-tenant', 'my-id', dto, true, ConversationMode.external);
            expect(result.tenantId).toBe('my-tenant');
            expect(result.id).toBe('my-id');
        });

        it('usa defaults quando DTO tem campos vazios', () => {
            const dto = {} as any;
            const result = toCreateData('tenant-1', 'id-1', dto, true, ConversationMode.external);
            expect(result.name).toBe('Assistente');
            expect(result.isActive).toBe(true);
        });
    });
});
