import { DEFAULT_PERSONALITY } from '../../config/default-personality.constant';
import type { Intent } from '../../domain/intent-strategy';

const INTENT_KEYS: Intent[] = [
    'booking',
    'cancel',
    'reschedule',
    'confirmation',
    'inquiry',
    'greeting',
    'farewell',
    'other',
];

/**
 * Constrói o objeto de criação de AssistantProfile (com intentModes e toneAdjustments)
 * a partir do DEFAULT_PERSONALITY para um tenant específico.
 */
export function buildDefaultAssistantProfileCreateInput(tenantId: string) {
    const profile =
        DEFAULT_PERSONALITY.profiles.find(p => p.id === DEFAULT_PERSONALITY.defaultProfileId) ??
        DEFAULT_PERSONALITY.profiles[0];

    if (!profile) {
        throw new Error('DEFAULT_PERSONALITY must define at least one profile');
    }

    return {
        tenantId,
        name: profile.name,
        personaBackground: profile.personaBackground,
        speakingStyle: profile.speakingStyle,
        principles: profile.principles,
        avoid: profile.avoid,
        linguisticTraitsOpenings: [] as string[],
        linguisticTraitsFillers: [] as string[],
        linguisticTraitsEmpathyMarkers: [] as string[],
        linguisticTraitsClarificationTactics: [] as string[],
        salesStrategy: profile.salesStrategy ?? null,
        tone: null as string | null,
        isActive: true,
        isDefault: true,
        intentModes: {
            create: INTENT_KEYS.map(intentKey => ({
                intentKey,
                value: profile.intentModes[intentKey] ?? '',
            })).filter(m => m.value !== ''),
        },
        toneAdjustments: {
            create: INTENT_KEYS.map(intentKey => {
                const adj = profile.toneAdjustmentsByIntent[intentKey];
                return {
                    intentKey,
                    styleModifier: adj?.styleModifier ?? null,
                    temperature: adj?.temperature ?? null,
                };
            }),
        },
    };
}
