/**
 * Rotas de plataforma (suporte): listagem de tenants para usuários de suporte/plataforma.
 * @module platform/presentation
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Controller, Get, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

export interface TenantListItemDto {
    id: string;
    name: string;
    slug: string | null;
}

@Controller('platform')
@UseGuards(FirebaseAuthGuard, PlatformAccessGuard)
export class PlatformController {
    constructor(private readonly prisma: PrismaService) {}

    /**
     * Lists all tenants (for support/platform users only).
     */
    @Get('tenants')
    async listTenants(): Promise<TenantListItemDto[]> {
        const tenants = await this.prisma.tenant.findMany({
            orderBy: { name: 'asc' },
            select: { id: true, name: true, slug: true },
        });
        return tenants.map(t => ({
            id: t.id,
            name: t.name,
            slug: t.slug,
        }));
    }
}
