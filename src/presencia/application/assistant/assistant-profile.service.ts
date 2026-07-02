import { Injectable, NotFoundException } from '@nestjs/common';
import { ConversationMode } from '@prisma/client';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DEFAULT_PERSONALITY } from '../../config/default-personality.constant';
import type {
    AssistantProfileDto,
    AssistantProfileListItemDto,
} from '../../presentation/dto/assistant-profile.dto';
import {
    toAssistantProfileDto,
    toAssistantProfileListItemDto,
    toCreateData,
    toUpdateData,
    type AssistantProfileWithRelations,
} from './assistant-profile-dto.mapper';
import { sanitizeTenantText, sanitizeTenantTextArray } from '../security/sanitize-tenant-text.util';

// ── Limits for each free-text persona field ──────────────────────────────────
const MAX_PERSONA_BACKGROUND = 1000;
const MAX_SPEAKING_STYLE = 500;
const MAX_SALES_STRATEGY = 800;
const MAX_PRINCIPLE_LENGTH = 300;
const MAX_PRINCIPLES_COUNT = 20;
const MAX_AVOID_LENGTH = 300;
const MAX_AVOID_COUNT = 20;
const MAX_LINGUISTIC_TRAIT = 200;
const MAX_LINGUISTIC_COUNT = 20;

const PROFILE_INCLUDE = { intentModes: true, toneAdjustments: true } as const;

@Injectable()
export class AssistantProfileService {
    constructor(private readonly prisma: PrismaService) {}

    async getDefaultProfile(
        tenantId: string,
        mode: ConversationMode = ConversationMode.external,
    ): Promise<AssistantProfileDto> {
        const row = await this.prisma.assistantProfile.findFirst({
            where: { tenantId, mode, isDefault: true, isActive: true },
            include: PROFILE_INCLUDE,
        });
        if (row) return toAssistantProfileDto(row as AssistantProfileWithRelations);
        return this.getSystemDefaultProfileDto();
    }

    async updateDefaultProfile(
        tenantId: string,
        partial: Partial<AssistantProfileDto>,
        mode: ConversationMode = ConversationMode.external,
    ): Promise<AssistantProfileDto> {
        // Sanitize free-text fields before any persistence
        const sanitized = this.sanitizeProfileFields(partial);

        const row = await this.prisma.assistantProfile.findFirst({
            where: { tenantId, mode, isDefault: true },
            include: PROFILE_INCLUDE,
        });
        const updateData = toUpdateData(sanitized as Partial<AssistantProfileDto>);
        if (row) {
            await this.upsertIntentModesAndToneAdjustments(row.id as string, sanitized);
            await this.prisma.assistantProfile.update({
                where: { id: row.id },
                data: updateData,
            });
            const updated = await this.prisma.assistantProfile.findUniqueOrThrow({
                where: { id: row.id },
                include: PROFILE_INCLUDE,
            });
            return toAssistantProfileDto(updated as AssistantProfileWithRelations);
        }
        const systemDefault =
            DEFAULT_PERSONALITY.profiles.find(p => p.id === DEFAULT_PERSONALITY.defaultProfileId) ??
            DEFAULT_PERSONALITY.profiles[0];
        if (!systemDefault) throw new Error('No system default profile');
        const createData = toCreateData(
            tenantId,
            `default-${tenantId}-${mode}`,
            sanitized as AssistantProfileDto,
            true,
            mode,
        );
        createData.name = createData.name ?? systemDefault.name;
        createData.personaBackground =
            createData.personaBackground ?? systemDefault.personaBackground;
        createData.speakingStyle = createData.speakingStyle ?? systemDefault.speakingStyle;
        createData.principles = createData.principles?.length
            ? createData.principles
            : systemDefault.principles;
        createData.avoid = createData.avoid?.length ? createData.avoid : systemDefault.avoid;
        createData.salesStrategy = createData.salesStrategy ?? systemDefault.salesStrategy ?? null;
        const created = await this.prisma.assistantProfile.create({ data: createData });
        const intentModes =
            sanitized.intentModes && Object.keys(sanitized.intentModes).length > 0
                ? sanitized.intentModes
                : (systemDefault.intentModes as Record<string, string>);
        const toneAdjustments =
            sanitized.toneAdjustmentsByIntent &&
            Object.keys(sanitized.toneAdjustmentsByIntent).length > 0
                ? sanitized.toneAdjustmentsByIntent
                : (systemDefault.toneAdjustmentsByIntent as Record<
                      string,
                      { styleModifier?: string; temperature?: number }
                  >);
        await this.createIntentModesAndToneAdjustments(
            created.id as string,
            intentModes as Record<string, string>,
            toneAdjustments as Record<string, { styleModifier?: string; temperature?: number }>,
        );
        const withRelations = await this.prisma.assistantProfile.findUniqueOrThrow({
            where: { id: created.id },
            include: PROFILE_INCLUDE,
        });
        return toAssistantProfileDto(withRelations as AssistantProfileWithRelations);
    }

    async listProfiles(
        tenantId: string,
        mode?: ConversationMode,
    ): Promise<AssistantProfileListItemDto[]> {
        const rows = await this.prisma.assistantProfile.findMany({
            where: { tenantId, ...(mode !== undefined ? { mode } : {}) },
            orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
        });
        return rows.map(toAssistantProfileListItemDto);
    }

    async getById(tenantId: string, id: string): Promise<AssistantProfileDto> {
        const row = await this.prisma.assistantProfile.findFirst({
            where: { id, tenantId },
            include: PROFILE_INCLUDE,
        });
        if (!row) throw new NotFoundException('Assistant profile not found');
        return toAssistantProfileDto(row as AssistantProfileWithRelations);
    }

    async create(
        tenantId: string,
        id: string,
        profile: AssistantProfileDto,
    ): Promise<AssistantProfileDto> {
        const sanitized = this.sanitizeProfileFields(profile);
        const count = await this.prisma.assistantProfile.count({ where: { tenantId } });
        const isDefault = count === 0;
        const data = toCreateData(
            tenantId,
            id,
            sanitized as AssistantProfileDto,
            isDefault,
            ConversationMode.external,
        );
        const created = await this.prisma.assistantProfile.create({ data });
        await this.createIntentModesAndToneAdjustments(
            created.id as string,
            (sanitized.intentModes ?? {}) as Record<string, string>,
            (sanitized.toneAdjustmentsByIntent ?? {}) as Record<
                string,
                { styleModifier?: string; temperature?: number }
            >,
        );
        const withRelations = await this.prisma.assistantProfile.findUniqueOrThrow({
            where: { id: created.id },
            include: PROFILE_INCLUDE,
        });
        return toAssistantProfileDto(withRelations as AssistantProfileWithRelations);
    }

    async update(
        tenantId: string,
        id: string,
        partial: Partial<AssistantProfileDto>,
    ): Promise<AssistantProfileDto> {
        const row = await this.prisma.assistantProfile.findFirst({
            where: { id, tenantId },
        });
        if (!row) throw new NotFoundException('Assistant profile not found');
        const sanitized = this.sanitizeProfileFields(partial);
        await this.upsertIntentModesAndToneAdjustments(row.id as string, sanitized);
        await this.prisma.assistantProfile.update({
            where: { id: row.id as string },
            data: toUpdateData(sanitized as Partial<AssistantProfileDto>),
        });
        const updated = await this.prisma.assistantProfile.findUniqueOrThrow({
            where: { id: row.id },
            include: PROFILE_INCLUDE,
        });
        return toAssistantProfileDto(updated as AssistantProfileWithRelations);
    }

    async delete(tenantId: string, id: string): Promise<void> {
        const row = await this.prisma.assistantProfile.findFirst({
            where: { id, tenantId },
        });
        if (!row) throw new NotFoundException('Assistant profile not found');
        const count = await this.prisma.assistantProfile.count({ where: { tenantId } });
        if (count <= 1) {
            throw new Error('Cannot delete the last profile');
        }
        if (row.isDefault) {
            const other = await this.prisma.assistantProfile.findFirst({
                where: { tenantId, id: { not: id } },
            });
            if (other) {
                await this.prisma.$transaction([
                    this.prisma.assistantProfile.update({
                        where: { id: other.id },
                        data: { isDefault: true },
                    }),
                    this.prisma.assistantProfile.delete({ where: { id: row.id } }),
                ]);
                return;
            }
        }
        await this.prisma.assistantProfile.delete({ where: { id: row.id } });
    }

    async setDefault(tenantId: string, id: string): Promise<AssistantProfileDto> {
        const row = await this.prisma.assistantProfile.findFirst({
            where: { id, tenantId },
        });
        if (!row) throw new NotFoundException('Assistant profile not found');
        await this.prisma.$transaction([
            this.prisma.assistantProfile.updateMany({
                where: { tenantId },
                data: { isDefault: false },
            }),
            this.prisma.assistantProfile.update({
                where: { id: row.id },
                data: { isDefault: true },
            }),
        ]);
        const updated = await this.prisma.assistantProfile.findUniqueOrThrow({
            where: { id: row.id },
            include: PROFILE_INCLUDE,
        });
        return toAssistantProfileDto(updated as AssistantProfileWithRelations);
    }

    private async createIntentModesAndToneAdjustments(
        assistantProfileId: string,
        intentModes: Record<string, string>,
        toneAdjustmentsByIntent: Record<string, { styleModifier?: string; temperature?: number }>,
    ): Promise<void> {
        const intentModeRows = Object.entries(intentModes).map(([intentKey, value]) => ({
            assistantProfileId,
            intentKey,
            value,
        }));
        const toneRows = Object.entries(toneAdjustmentsByIntent).map(([intentKey, adj]) => ({
            assistantProfileId,
            intentKey,
            styleModifier: adj.styleModifier ?? null,
            temperature: adj.temperature ?? null,
        }));
        if (intentModeRows.length)
            await this.prisma.assistantProfileIntentMode.createMany({ data: intentModeRows });
        if (toneRows.length)
            await this.prisma.assistantProfileToneAdjustment.createMany({ data: toneRows });
    }

    // ── Sanitization ────────────────────────────────────────────────────────

    /**
     * Aplica injection-check + PII redaction + length cap em todos os campos
     * de texto livre de um perfil (parcial ou completo).
     */
    private sanitizeProfileFields<T extends Partial<AssistantProfileDto>>(profile: T): T {
        const out = { ...profile };

        if (out.personaBackground != null) {
            out.personaBackground = sanitizeTenantText(
                out.personaBackground,
                MAX_PERSONA_BACKGROUND,
                'personaBackground',
            );
        }
        if (out.speakingStyle != null) {
            out.speakingStyle = sanitizeTenantText(
                out.speakingStyle,
                MAX_SPEAKING_STYLE,
                'speakingStyle',
            );
        }
        if (out.salesStrategy != null) {
            out.salesStrategy = sanitizeTenantText(
                out.salesStrategy,
                MAX_SALES_STRATEGY,
                'salesStrategy',
            );
        }
        if (out.principles?.length) {
            out.principles = sanitizeTenantTextArray(
                out.principles,
                MAX_PRINCIPLE_LENGTH,
                'principles',
                MAX_PRINCIPLES_COUNT,
            );
        }
        if (out.avoid?.length) {
            out.avoid = sanitizeTenantTextArray(
                out.avoid,
                MAX_AVOID_LENGTH,
                'avoid',
                MAX_AVOID_COUNT,
            );
        }
        if (out.linguisticTraits) {
            const lt = out.linguisticTraits;
            if (lt.openings?.length)
                lt.openings = sanitizeTenantTextArray(
                    lt.openings,
                    MAX_LINGUISTIC_TRAIT,
                    'linguisticTraits.openings',
                    MAX_LINGUISTIC_COUNT,
                );
            if (lt.fillers?.length)
                lt.fillers = sanitizeTenantTextArray(
                    lt.fillers,
                    MAX_LINGUISTIC_TRAIT,
                    'linguisticTraits.fillers',
                    MAX_LINGUISTIC_COUNT,
                );
            if (lt.empathyMarkers?.length)
                lt.empathyMarkers = sanitizeTenantTextArray(
                    lt.empathyMarkers,
                    MAX_LINGUISTIC_TRAIT,
                    'linguisticTraits.empathyMarkers',
                    MAX_LINGUISTIC_COUNT,
                );
            if (lt.clarificationTactics?.length)
                lt.clarificationTactics = sanitizeTenantTextArray(
                    lt.clarificationTactics,
                    MAX_LINGUISTIC_TRAIT,
                    'linguisticTraits.clarificationTactics',
                    MAX_LINGUISTIC_COUNT,
                );
            out.linguisticTraits = lt;
        }

        return out;
    }

    private async upsertIntentModesAndToneAdjustments(
        assistantProfileId: string,
        partial: Partial<AssistantProfileDto>,
    ): Promise<void> {
        const hasIntentModes = partial.intentModes !== undefined;
        const hasToneAdjustments = partial.toneAdjustmentsByIntent !== undefined;
        if (!hasIntentModes && !hasToneAdjustments) return;
        if (hasIntentModes) {
            await this.prisma.assistantProfileIntentMode.deleteMany({
                where: { assistantProfileId },
            });
            const entries = Object.entries(partial.intentModes!);
            if (entries.length)
                await this.prisma.assistantProfileIntentMode.createMany({
                    data: entries.map(([intentKey, value]) => ({
                        assistantProfileId,
                        intentKey,
                        value,
                    })),
                });
        }
        if (hasToneAdjustments) {
            await this.prisma.assistantProfileToneAdjustment.deleteMany({
                where: { assistantProfileId },
            });
            const entries = Object.entries(partial.toneAdjustmentsByIntent!);
            if (entries.length)
                await this.prisma.assistantProfileToneAdjustment.createMany({
                    data: entries.map(([intentKey, adj]) => ({
                        assistantProfileId,
                        intentKey,
                        styleModifier: adj?.styleModifier ?? null,
                        temperature: adj?.temperature ?? null,
                    })),
                });
        }
    }

    private getSystemDefaultProfileDto(): AssistantProfileDto {
        const p =
            DEFAULT_PERSONALITY.profiles.find(x => x.id === DEFAULT_PERSONALITY.defaultProfileId) ??
            DEFAULT_PERSONALITY.profiles[0];
        if (!p) {
            return {
                name: 'Assistente',
                personaBackground: '',
                speakingStyle: '',
                principles: [],
                avoid: [],
                intentModes: {},
                toneAdjustmentsByIntent: {},
                salesStrategy: '',
                isActive: true,
            };
        }
        return {
            name: p.name,
            personaBackground: p.personaBackground,
            speakingStyle: p.speakingStyle,
            principles: p.principles,
            avoid: p.avoid,
            intentModes: p.intentModes as Record<string, string>,
            toneAdjustmentsByIntent: p.toneAdjustmentsByIntent as Record<
                string,
                { styleModifier?: string; temperature?: number }
            >,
            salesStrategy: p.salesStrategy,
            linguisticTraits: p.linguisticTraits?.length
                ? {
                      openings: [],
                      fillers: [],
                      empathyMarkers: [],
                      clarificationTactics: p.linguisticTraits,
                  }
                : undefined,
            isActive: true,
        };
    }
}
