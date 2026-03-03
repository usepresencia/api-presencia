import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

export interface AvailabilityItemDto {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
}

export interface AvailabilityResponse {
    id: string;
    professionalProfileId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    createdAt: Date;
    updatedAt: Date;
}

@Injectable()
export class ProfessionalAvailabilityService {
    constructor(private readonly prisma: PrismaService) {}

    async listMyAvailability(professionalProfileId: string): Promise<AvailabilityResponse[]> {
        const list = await this.prisma.professionalAvailability.findMany({
            where: { professionalProfileId },
            orderBy: { dayOfWeek: 'asc' },
        });
        return list.map(a => ({
            id: a.id,
            professionalProfileId: a.professionalProfileId,
            dayOfWeek: a.dayOfWeek,
            startTime: a.startTime,
            endTime: a.endTime,
            createdAt: a.createdAt,
            updatedAt: a.updatedAt,
        }));
    }

    async putMyAvailability(
        professionalProfileId: string,
        items: AvailabilityItemDto[],
    ): Promise<AvailabilityResponse[]> {
        await this.prisma.professionalAvailability.deleteMany({
            where: { professionalProfileId },
        });

        if (items.length > 0) {
            await this.prisma.professionalAvailability.createMany({
                data: items.map(item => ({
                    professionalProfileId,
                    dayOfWeek: item.dayOfWeek,
                    startTime: item.startTime,
                    endTime: item.endTime,
                })),
            });
        }

        return this.listMyAvailability(professionalProfileId);
    }
}
