import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { formatCurrencyBRL } from '@/shared/utils/currency.util';
import type { CatalogEntry } from './presencia-prompt.builder.service';

export interface TenantContext {
    tenantName: string;
    supervisorName: string;
    /** Serviços ativos com os ids reais, injetados no prompt (ver buildCatalogSection). */
    catalog: CatalogEntry[];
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

        const [tenant, services] = await Promise.all([
            this.prisma.tenant.findUnique({
                where: { id: tenantId },
                select: {
                    name: true,
                    owner: { select: { name: true } },
                },
            }),
            this.prisma.service.findMany({
                where: { tenantId, isActive: true },
                select: {
                    id: true,
                    name: true,
                    durationMinutes: true,
                    price: true,
                    professionalProfileId: true,
                    occupiesSchedule: true,
                    professionalProfile: { select: { displayName: true } },
                },
                orderBy: { name: 'asc' },
            }),
        ]);

        if (!tenant) {
            throw new NotFoundException(`Tenant ${tenantId} não encontrado`);
        }

        const context: TenantContext = {
            tenantName: tenant.name,
            supervisorName: tenant.owner?.name ?? 'Supervisor',
            catalog: services.map(service => ({
                serviceId: service.id,
                name: service.name,
                durationMinutes: service.durationMinutes,
                price: formatCurrencyBRL(service.price.toNumber()),
                professionalProfileId: service.professionalProfileId,
                professionalName: service.professionalProfile.displayName,
                occupiesSchedule: service.occupiesSchedule,
            })),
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
