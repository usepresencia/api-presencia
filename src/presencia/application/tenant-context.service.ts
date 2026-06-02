import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

export interface TenantContext {
    tenantName: string;
    supervisorName: string;
}

interface CacheEntry {
    value: TenantContext;
    expiresAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class TenantContextService {
    private readonly logger = new Logger(TenantContextService.name);
    private readonly cache = new Map<string, CacheEntry>();

    constructor(private readonly prisma: PrismaService) {}

    async getTenantContext(tenantId: string): Promise<TenantContext> {
        const cached = this.cache.get(tenantId);
        if (cached && cached.expiresAt > Date.now()) {
            return cached.value;
        }

        const tenant = await this.prisma.tenant.findUnique({
            where: { id: tenantId },
            select: {
                name: true,
                owner: { select: { name: true } },
            },
        });

        if (!tenant) {
            throw new NotFoundException(`Tenant ${tenantId} não encontrado`);
        }

        const context: TenantContext = {
            tenantName: tenant.name,
            supervisorName: tenant.owner?.name ?? 'Supervisor',
        };

        this.cache.set(tenantId, {
            value: context,
            expiresAt: Date.now() + CACHE_TTL_MS,
        });

        return context;
    }

    invalidate(tenantId: string): void {
        this.cache.delete(tenantId);
    }
}
