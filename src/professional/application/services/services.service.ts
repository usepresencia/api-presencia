import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { CloudinaryMediaService } from '@/shared/application/media/cloudinary-media.service';
import { agendaNow } from '@/shared/utils/agenda-clock';

export interface ServiceResponse {
    id: string;
    tenantId: string;
    professionalProfileId: string;
    name: string;
    description: string | null;
    durationMinutes: number;
    price: number;
    imageUrl: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
}

export interface CreateServiceDto {
    name: string;
    description?: string | null;
    durationMinutes: number;
    price: number;
    imageUrl?: string | null;
}

export interface UpdateServiceDto {
    name?: string;
    description?: string | null;
    durationMinutes?: number;
    price?: number;
    imageUrl?: string | null;
    isActive?: boolean;
}

type ServiceRow = {
    id: string;
    tenantId: string;
    professionalProfileId: string;
    name: string;
    description: string | null;
    durationMinutes: number;
    price: { toNumber?: () => number } | number;
    imageUrl: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
};

@Injectable()
export class ProfessionalServicesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly cloudinaryMedia: CloudinaryMediaService,
    ) {}

    async listMyServices(
        professionalProfileId: string,
        includeInactive = false,
    ): Promise<ServiceResponse[]> {
        const where: { professionalProfileId: string; isActive?: boolean } = {
            professionalProfileId,
        };
        if (!includeInactive) where.isActive = true;

        const list = await this.prisma.service.findMany({
            where,
            orderBy: { name: 'asc' },
        });
        return list.map((s: ServiceRow) => this.toResponse(s));
    }

    async createService(
        tenantId: string,
        professionalProfileId: string,
        dto: CreateServiceDto,
    ): Promise<ServiceResponse> {
        const created = await this.prisma.service.create({
            data: {
                tenantId,
                professionalProfileId,
                name: dto.name.trim(),
                description: dto.description?.trim() ?? null,
                durationMinutes: dto.durationMinutes,
                price: dto.price,
                imageUrl: dto.imageUrl ?? null,
            },
        });
        return this.toResponse(created as ServiceRow);
    }

    async updateService(
        tenantId: string,
        professionalProfileId: string,
        serviceId: string,
        dto: UpdateServiceDto,
    ): Promise<ServiceResponse> {
        const existing = await this.prisma.service.findFirst({
            where: {
                id: serviceId,
                professionalProfileId,
                tenantId,
            },
        });
        if (!existing) {
            throw new NotFoundException('Serviço não encontrado');
        }
        if (dto.imageUrl !== undefined && dto.imageUrl !== existing.imageUrl && existing.imageUrl) {
            await this.cloudinaryMedia.deleteByUrl(existing.imageUrl);
        }
        const updated = await this.prisma.service.update({
            where: { id: serviceId },
            data: {
                ...(dto.name !== undefined && { name: dto.name.trim() }),
                ...(dto.description !== undefined && {
                    description: (dto.description?.trim() ?? null) as string | null,
                }),
                ...(dto.durationMinutes !== undefined && { durationMinutes: dto.durationMinutes }),
                ...(dto.price !== undefined && { price: dto.price }),
                ...(dto.imageUrl !== undefined && { imageUrl: dto.imageUrl }),
                ...(dto.isActive !== undefined && { isActive: dto.isActive }),
            },
        });
        return this.toResponse(updated as ServiceRow);
    }

    async deleteService(
        tenantId: string,
        professionalProfileId: string,
        serviceId: string,
    ): Promise<void> {
        const existing = await this.prisma.service.findFirst({
            where: {
                id: serviceId,
                professionalProfileId,
                tenantId,
            },
        });
        if (!existing) {
            throw new NotFoundException('Serviço não encontrado');
        }
        const futureAppointments = await this.prisma.appointment.count({
            where: {
                serviceId,
                tenantId,
                professionalProfileId,
                dateTime: { gte: agendaNow() },
                status: { not: 'cancelled' },
            },
        });
        if (futureAppointments > 0) {
            throw new ConflictException(
                'Não é possível excluir o serviço: existem agendamentos futuros vinculados a ele.',
            );
        }
        await this.prisma.service.update({
            where: { id: serviceId },
            data: { isActive: false },
        });
    }

    private toResponse(s: ServiceRow): ServiceResponse {
        return {
            id: s.id,
            tenantId: s.tenantId,
            professionalProfileId: s.professionalProfileId,
            name: s.name,
            description: s.description,
            durationMinutes: s.durationMinutes,
            price: typeof s.price === 'number' ? s.price : Number(s.price),
            imageUrl: s.imageUrl,
            isActive: s.isActive,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
        };
    }
}
