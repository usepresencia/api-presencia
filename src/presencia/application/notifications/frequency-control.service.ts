import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

const DEFAULT_COOLDOWN_MINUTES = 60;
const DEFAULT_MAX_PER_DAY = 5;

@Injectable()
export class FrequencyControlService {
    constructor(private readonly prisma: PrismaService) {}

    async canSend(params: {
        tenantId: string;
        contactId: string;
        cooldownGroup?: string;
        cooldownMinutes?: number;
        maxPerDay?: number;
    }): Promise<boolean> {
        const { tenantId, contactId, cooldownGroup, cooldownMinutes, maxPerDay } = params;

        if (cooldownGroup) {
            const recentByCooldown = await this.countRecentByCooldownGroup(
                cooldownGroup,
                cooldownMinutes ?? DEFAULT_COOLDOWN_MINUTES,
            );
            if (recentByCooldown > 0) return false;
        }

        const dailyCount = await this.countTodayByContact(tenantId, contactId);
        if (dailyCount >= (maxPerDay ?? DEFAULT_MAX_PER_DAY)) return false;

        return true;
    }

    private async countRecentByCooldownGroup(
        cooldownGroup: string,
        withinMinutes: number,
    ): Promise<number> {
        const since = new Date(Date.now() - withinMinutes * 60 * 1000);
        return this.prisma.notificationDelivery.count({
            where: {
                cooldownGroup,
                sentAt: { gte: since },
            },
        });
    }

    private async countTodayByContact(tenantId: string, contactId: string): Promise<number> {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        return this.prisma.notificationDelivery.count({
            where: {
                tenantId,
                contactId,
                sentAt: { gte: startOfDay },
            },
        });
    }
}
