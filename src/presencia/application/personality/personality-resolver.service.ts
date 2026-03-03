import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DEFAULT_PERSONALITY } from '../../config/default-personality.constant';
import type { PersonalityProfile } from '../../config/personality.types';
import type { AssistantProfileWithRelations } from '../assistant/assistant-profile-dto.mapper';
import { assistantProfileToPersonalityProfile } from './assistant-profile-to-personality.mapper';
import { EnsureDefaultAssistantProfileService } from './ensure-default-assistant-profile.service';

@Injectable()
export class PersonalityResolverService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly ensureDefaultProfile: EnsureDefaultAssistantProfileService,
    ) {}

    /**
     * Returns the active personality profile for the tenant.
     * Reads from AssistantProfile (isDefault = true) with intentModes and toneAdjustments.
     * If none exists, ensures a default profile is created (lazy) and returns it; otherwise returns in-memory default.
     */
    async getActiveProfile(tenantId: string): Promise<PersonalityProfile> {
        let row = await this.prisma.assistantProfile.findFirst({
            where: { tenantId, isDefault: true, isActive: true },
            include: { intentModes: true, toneAdjustments: true },
        });
        if (!row) {
            await this.ensureDefaultProfile.ensureDefaultProfileForTenant(tenantId);
            row = await this.prisma.assistantProfile.findFirst({
                where: { tenantId, isDefault: true, isActive: true },
                include: { intentModes: true, toneAdjustments: true },
            });
        }
        if (row) {
            return assistantProfileToPersonalityProfile(row as AssistantProfileWithRelations);
        }
        const defaultProfile =
            DEFAULT_PERSONALITY.profiles.find(p => p.id === DEFAULT_PERSONALITY.defaultProfileId) ??
            DEFAULT_PERSONALITY.profiles[0];
        if (!defaultProfile) {
            throw new Error('No personality profile found');
        }
        return defaultProfile;
    }
}
