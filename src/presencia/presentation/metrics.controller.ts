import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { ProfessionalGuard } from '@/shared/infrastructure/auth/professional.guard';
import { MetricsService, type TenantMetrics } from '../application/observability/metrics.service';

@Controller('presencia/metrics')
@UseGuards(FirebaseAuthGuard, TenantIsolationGuard, ProfessionalGuard)
export class MetricsController {
    constructor(private readonly metricsService: MetricsService) {}

    @Get()
    async getMetrics(
        @Req() req: { tenantId: string },
        @Query('from') fromStr?: string,
        @Query('to') toStr?: string,
    ): Promise<TenantMetrics> {
        const now = new Date();
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

        const from = fromStr ? new Date(fromStr) : thirtyDaysAgo;
        const to = toStr ? new Date(toStr) : now;

        return this.metricsService.getTenantMetrics(req.tenantId, { from, to });
    }
}
