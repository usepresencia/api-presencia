import {
    IsArray,
    IsBoolean,
    IsObject,
    IsOptional,
    IsString,
    ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/** Tone values accepted by the front. */
export const ASSISTANT_TONE_VALUES = [
    'Elegant_Warmth',
    'Charismatic',
    'friendly',
    'warm',
    'professional',
    'direct',
] as const;
export type AssistantTone = (typeof ASSISTANT_TONE_VALUES)[number];

export class LinguisticTraitsDto {
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    openings?: string[];

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    fillers?: string[];

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    empathyMarkers?: string[];

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    clarificationTactics?: string[];
}

/** Per-intent tone override (style and temperature). */
export class ToneAdjustmentDto {
    @IsOptional()
    @IsString()
    styleModifier?: string;

    @IsOptional()
    temperature?: number;
}

/**
 * Full profile DTO: response of GET default / GET by id; body of PUT and POST create.
 * PUT default accepts partial (patch).
 */
export class AssistantProfileDto {
    @IsOptional()
    @IsString()
    name?: string;

    @IsOptional()
    @IsString()
    personaBackground?: string;

    @IsOptional()
    @IsString()
    speakingStyle?: string;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    principles?: string[];

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    avoid?: string[];

    @IsOptional()
    @IsObject()
    intentModes?: Record<string, string>;

    @IsOptional()
    @IsObject()
    toneAdjustmentsByIntent?: Record<string, ToneAdjustmentDto>;

    @IsOptional()
    @IsString()
    salesStrategy?: string;

    @IsOptional()
    @ValidateNested()
    @Type(() => LinguisticTraitsDto)
    linguisticTraits?: LinguisticTraitsDto;

    @IsOptional()
    @IsString()
    tone?: AssistantTone | string;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}

/** Item in GET /assistant/profiles list. */
export class AssistantProfileListItemDto {
    id: string;
    name: string;
    isDefault: boolean;
}

/** Body of POST /assistant/profile (create). */
export class CreateAssistantProfileBodyDto {
    @IsString()
    id: string;

    @ValidateNested()
    @Type(() => AssistantProfileDto)
    profile: AssistantProfileDto;
}
