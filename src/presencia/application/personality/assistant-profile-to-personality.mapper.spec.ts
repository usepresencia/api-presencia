import { assistantProfileToPersonalityProfile } from './assistant-profile-to-personality.mapper';

describe('assistantProfileToPersonalityProfile', () => {
    const mockProfile = {
        id: '1',
        name: 'Marina',
        personaBackground: 'Receptionist',
        speakingStyle: 'formal',
        principles: ['honesty'],
        avoid: ['rudeness'],
        salesStrategy: 'gentle',
        linguisticTraitsOpenings: ['Hi'],
        linguisticTraitsFillers: ['um'],
        linguisticTraitsEmpathyMarkers: ['I understand'],
        linguisticTraitsClarificationTactics: ['Could you clarify'],
        intentModes: [
            { intentKey: 'booking', value: 'help book' },
            { intentKey: 'inquiry', value: 'answer questions' },
        ],
        toneAdjustments: [{ intentKey: 'booking', styleModifier: 'friendly', temperature: 0.7 }],
    };

    it('mapeia campos básicos corretamente', () => {
        const result = assistantProfileToPersonalityProfile(mockProfile as any);
        expect(result.id).toBe('1');
        expect(result.name).toBe('Marina');
        expect(result.personaBackground).toBe('Receptionist');
    });

    it('mapeia intentModes para objeto', () => {
        const result = assistantProfileToPersonalityProfile(mockProfile as any);
        expect(result.intentModes).toHaveProperty('booking');
        expect(result.intentModes['booking']).toBe('help book');
    });

    it('mapeia toneAdjustmentsByIntent corretamente', () => {
        const result = assistantProfileToPersonalityProfile(mockProfile as any);
        expect(result.toneAdjustmentsByIntent).toHaveProperty('booking');
        expect(result.toneAdjustmentsByIntent['booking'].styleModifier).toBe('friendly');
    });

    it('trata arrays vazios corretamente', () => {
        const profile = { ...mockProfile, principles: undefined, avoid: undefined };
        const result = assistantProfileToPersonalityProfile(profile as any);
        expect(result.principles).toEqual([]);
        expect(result.avoid).toEqual([]);
    });
});
