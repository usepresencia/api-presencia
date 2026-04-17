import type { PersonalityProfile, ToneAdjustment } from '../../config/personality.types';
import type { Intent } from '../../domain/intent-strategy';
import type { AssistantProfileWithRelations } from '../assistant/assistant-profile-dto.mapper';

/** Build string[] for PersonalityProfile.linguisticTraits from the 4 columns. */
function linguisticTraitsFromColumns(row: {
    linguisticTraitsOpenings: string[];
    linguisticTraitsFillers: string[];
    linguisticTraitsEmpathyMarkers: string[];
    linguisticTraitsClarificationTactics: string[];
}): string[] | undefined {
    const parts: string[] = [];
    if (row.linguisticTraitsOpenings?.length)
        parts.push(`Openings: ${row.linguisticTraitsOpenings.join(', ')}`);
    if (row.linguisticTraitsFillers?.length)
        parts.push(`Fillers: ${row.linguisticTraitsFillers.join(', ')}`);
    if (row.linguisticTraitsEmpathyMarkers?.length)
        parts.push(`Empathy: ${row.linguisticTraitsEmpathyMarkers.join(', ')}`);
    if (row.linguisticTraitsClarificationTactics?.length)
        parts.push(`Clarification: ${row.linguisticTraitsClarificationTactics.join(', ')}`);
    return parts.length ? parts : undefined;
}

/**
 * Maps AssistantProfile (with intentModes and toneAdjustments relations) to PersonalityProfile.
 */
export function assistantProfileToPersonalityProfile(
    row: AssistantProfileWithRelations,
): PersonalityProfile {
    const intentModes = row.intentModes.reduce(
        (acc, m) => ({ ...acc, [m.intentKey]: m.value }),
        {} as Partial<Record<Intent, string>>,
    );
    const toneAdjustmentsByIntent = row.toneAdjustments.reduce(
        (acc, t) => ({
            ...acc,
            [t.intentKey]: {
                styleModifier: t.styleModifier ?? undefined,
                temperature: t.temperature ?? undefined,
            } as ToneAdjustment,
        }),
        {} as Partial<Record<Intent, ToneAdjustment>>,
    );
    return {
        id: row.id,
        name: row.name,
        personaBackground: row.personaBackground,
        speakingStyle: row.speakingStyle,
        principles: row.principles ?? [],
        avoid: row.avoid ?? [],
        intentModes,
        toneAdjustmentsByIntent,
        salesStrategy: row.salesStrategy ?? undefined,
        linguisticTraits: linguisticTraitsFromColumns(
            row as Parameters<typeof linguisticTraitsFromColumns>[0],
        ),
        languages: row.languages?.length ? row.languages : ['pt-BR'],
    };
}
