import type { Intent } from '../domain/intent-strategy';

/** Per-intent tone override (style and temperature). */
export interface ToneAdjustment {
    styleModifier?: string;
    temperature?: number;
}

/** Single personality profile: persona, style, principles, intent modes, tone adjustments. */
export interface PersonalityProfile {
    id: string;
    name: string;
    personaBackground: string;
    speakingStyle: string;
    principles: string[];
    avoid: string[];
    intentModes: Partial<Record<Intent, string>>;
    toneAdjustmentsByIntent: Partial<Record<Intent, ToneAdjustment>>;
    salesStrategy?: string;
    linguisticTraits?: string[];
    /**
     * Idiomas suportados em BCP-47 (ex: ["pt-BR", "en-US"]).
     * O primeiro item é o idioma primário da resposta.
     * @default ["pt-BR"]
     */
    languages?: string[];
}

/** Full personality config: list of profiles and the default profile id. */
export interface PersonalityConfig {
    profiles: PersonalityProfile[];
    defaultProfileId: string;
}
