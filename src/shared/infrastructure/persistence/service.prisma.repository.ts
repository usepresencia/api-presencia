import { Injectable } from '@nestjs/common';
import { ServiceEntity } from '@/shared/model/entities/service.entity';
import type { IServiceRepository } from '@/shared/model/repositories/service.repository.interface';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

@Injectable()
export class ServicePrismaRepository implements IServiceRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findById(id: string): Promise<ServiceEntity | null> {
        const service = await this.prisma.service.findUnique({
            where: { id },
        });
        if (!service) return null;
        type ServiceRow = Parameters<typeof ServiceEntity.fromPersistence>[0];
        return ServiceEntity.fromPersistence({
            ...service,
            price: Number(service.price),
        } as ServiceRow);
    }

    async findManyByTenantId(tenantId: string): Promise<ServiceEntity[]> {
        const list = await this.prisma.service.findMany({
            where: { tenantId, isActive: true },
        });
        type ServiceRow = Parameters<typeof ServiceEntity.fromPersistence>[0];
        return list.map(s =>
            ServiceEntity.fromPersistence({
                ...s,
                price: Number(s.price),
            } as ServiceRow),
        );
    }

    async findByProfessionalId(professionalProfileId: string): Promise<ServiceEntity[]> {
        const list = await this.prisma.service.findMany({
            where: { professionalProfileId },
        });
        type ServiceRow = Parameters<typeof ServiceEntity.fromPersistence>[0];
        return list.map(s =>
            ServiceEntity.fromPersistence({
                ...s,
                price: Number(s.price),
            } as ServiceRow),
        );
    }

    async findByIdAndProfessionalId(
        id: string,
        professionalProfileId: string,
    ): Promise<ServiceEntity | null> {
        const service = await this.prisma.service.findFirst({
            where: { id, professionalProfileId },
        });
        if (!service) return null;
        type ServiceRow = Parameters<typeof ServiceEntity.fromPersistence>[0];
        return ServiceEntity.fromPersistence({
            ...service,
            price: Number(service.price),
        } as ServiceRow);
    }

    async save(entity: ServiceEntity): Promise<void> {
        await this.prisma.service.upsert({
            where: { id: entity.id },
            create: {
                id: entity.id,
                tenantId: entity.tenantId,
                professionalProfileId: entity.professionalProfileId,
                name: entity.name,
                description: entity.description,
                durationMinutes: entity.durationMinutes,
                price: entity.getPriceValue(),
                imageUrl: entity.imageUrl,
            },
            update: {
                name: entity.name,
                description: entity.description,
                durationMinutes: entity.durationMinutes,
                price: entity.getPriceValue(),
                imageUrl: entity.imageUrl,
            },
        });
    }
}
