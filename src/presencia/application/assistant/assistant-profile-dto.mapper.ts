import type {
    AssistantProfile,
    AssistantProfileIntentMode,
    AssistantProfileToneAdjustment,
    ConversationMode,
} from '@prisma/client';
import {
    ASSISTANT_TONE_VALUES,
    type AssistantProfileDto,
    type AssistantProfileListItemDto,
    type LinguisticTraitsDto,
    type ToneAdjustmentDto,
    type AssistantTone,
} from '../../presentation/dto/assistant-profile.dto';

/** AssistantProfile with relations loaded (for GET default / GET by id). */
export type AssistantProfileWithRelations = AssistantProfile & {
    intentModes: AssistantProfileIntentMode[];
    toneAdjustments: AssistantProfileToneAdjustment[];
};

function buildIntentModesMap(
    items: { intentKey: string; value: string }[],
): Record<string, string> {
    const out: Record<string, string> = {};
    for (const item of items) out[item.intentKey] = item.value;
    return out;
}

function buildToneAdjustmentsMap(
    items: { intentKey: string; styleModifier: string | null; temperature: number | null }[],
): Record<string, ToneAdjustmentDto> {
    const out: Record<string, ToneAdjustmentDto> = {};
    for (const item of items) {
        out[item.intentKey] = {
            styleModifier: item.styleModifier ?? undefined,
            temperature: item.temperature ?? undefined,
        };
    }
    return out;
}

function linguisticTraitsFromColumns(row: AssistantProfile): LinguisticTraitsDto | undefined {
    const hasOpenings = row.linguisticTraitsOpenings?.length;
    const hasFillers = row.linguisticTraitsFillers?.length;
    const hasEmpathy = row.linguisticTraitsEmpathyMarkers?.length;
    const hasClarification = row.linguisticTraitsClarificationTactics?.length;
    if (!hasOpenings && !hasFillers && !hasEmpathy && !hasClarification) return undefined;
    return {
        openings: row.linguisticTraitsOpenings ?? undefined,
        fillers: row.linguisticTraitsFillers ?? undefined,
        empathyMarkers: row.linguisticTraitsEmpathyMarkers ?? undefined,
        clarificationTactics: row.linguisticTraitsClarificationTactics ?? undefined,
    };
}

function normalizeTone(tone: string | null): AssistantTone | undefined {
    if (!tone) return undefined;
    return ASSISTANT_TONE_VALUES.includes(tone as AssistantTone)
        ? (tone as AssistantTone)
        : undefined;
}

/** Map Prisma AssistantProfile (with relations) to AssistantProfileDto. */
export function toAssistantProfileDto(row: AssistantProfileWithRelations): AssistantProfileDto {
    return {
        name: row.name,
        personaBackground: row.personaBackground,
        speakingStyle: row.speakingStyle,
        principles: row.principles ?? [],
        avoid: row.avoid ?? [],
        intentModes: buildIntentModesMap(row.intentModes as { intentKey: string; value: string }[]),
        toneAdjustmentsByIntent: buildToneAdjustmentsMap(
            row.toneAdjustments as {
                intentKey: string;
                styleModifier: string | null;
                temperature: number | null;
            }[],
        ),
        salesStrategy: row.salesStrategy ?? undefined,
        linguisticTraits: linguisticTraitsFromColumns(row as AssistantProfile),
        tone: normalizeTone(row.tone),
        isActive: row.isActive,
    };
}

/** Map Prisma AssistantProfile to list item (no relations needed). */
export function toAssistantProfileListItemDto(row: AssistantProfile): AssistantProfileListItemDto {
    return {
        id: row.id,
        name: row.name,
        isDefault: row.isDefault,
    };
}

/** Data for prisma.assistantProfile.create (scalars + 4 linguistic columns only). */
export interface AssistantProfileCreateData {
    id: string;
    tenantId: string;
    mode: ConversationMode;
    name: string;
    personaBackground: string;
    speakingStyle: string;
    principles: string[];
    avoid: string[];
    linguisticTraitsOpenings: string[];
    linguisticTraitsFillers: string[];
    linguisticTraitsEmpathyMarkers: string[];
    linguisticTraitsClarificationTactics: string[];
    salesStrategy?: string | null;
    tone?: string | null;
    isActive: boolean;
    isDefault: boolean;
}

/** Map DTO to profile create data (no intentModes/toneAdjustmentsByIntent; service handles those). */
export function toCreateData(
    tenantId: string,
    id: string,
    dto: AssistantProfileDto,
    isDefault: boolean,
    mode: ConversationMode,
): AssistantProfileCreateData {
    const lt = dto.linguisticTraits;
    return {
        id,
        tenantId,
        mode,
        name: dto.name ?? 'Assistente',
        personaBackground: dto.personaBackground ?? '',
        speakingStyle: dto.speakingStyle ?? '',
        principles: dto.principles ?? [],
        avoid: dto.avoid ?? [],
        linguisticTraitsOpenings: lt?.openings ?? [],
        linguisticTraitsFillers: lt?.fillers ?? [],
        linguisticTraitsEmpathyMarkers: lt?.empathyMarkers ?? [],
        linguisticTraitsClarificationTactics: lt?.clarificationTactics ?? [],
        salesStrategy: dto.salesStrategy ?? null,
        tone: dto.tone ?? null,
        isActive: dto.isActive ?? true,
        isDefault,
    };
}

/** Data for prisma.assistantProfile.update (partial, scalars + 4 columns only). */
export interface AssistantProfileUpdateData {
    name?: string;
    personaBackground?: string;
    speakingStyle?: string;
    principles?: string[];
    avoid?: string[];
    linguisticTraitsOpenings?: string[];
    linguisticTraitsFillers?: string[];
    linguisticTraitsEmpathyMarkers?: string[];
    linguisticTraitsClarificationTactics?: string[];
    salesStrategy?: string | null;
    tone?: string | null;
    isActive?: boolean;
    isDefault?: boolean;
}

/** Map partial DTO to profile update data (only defined fields). Service handles intentModes/toneAdjustmentsByIntent. */
export function toUpdateData(dto: Partial<AssistantProfileDto>): AssistantProfileUpdateData {
    const data: AssistantProfileUpdateData = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.personaBackground !== undefined) data.personaBackground = dto.personaBackground;
    if (dto.speakingStyle !== undefined) data.speakingStyle = dto.speakingStyle;
    if (dto.principles !== undefined) data.principles = dto.principles;
    if (dto.avoid !== undefined) data.avoid = dto.avoid;
    if (dto.salesStrategy !== undefined) data.salesStrategy = dto.salesStrategy;
    if (dto.tone !== undefined) data.tone = dto.tone;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.linguisticTraits !== undefined) {
        data.linguisticTraitsOpenings = dto.linguisticTraits.openings;
        data.linguisticTraitsFillers = dto.linguisticTraits.fillers;
        data.linguisticTraitsEmpathyMarkers = dto.linguisticTraits.empathyMarkers;
        data.linguisticTraitsClarificationTactics = dto.linguisticTraits.clarificationTactics;
    }
    return data;
}
