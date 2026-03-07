import { Injectable } from '@nestjs/common';
import type { IFavoriteRepository } from '@/shared/model/repositories/favorite.repository.interface';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

@Injectable()
export class FavoritePrismaRepository implements IFavoriteRepository {
    constructor(private readonly prisma: PrismaService) {}

    async exists(userId: string, professionalProfileId: string): Promise<boolean> {
        const fav = await this.prisma.favorite.findUnique({
            where: {
                userId_professionalProfileId: { userId, professionalProfileId },
            },
        });
        return fav != null;
    }

    async add(userId: string, professionalProfileId: string): Promise<void> {
        await this.prisma.favorite.upsert({
            where: {
                userId_professionalProfileId: { userId, professionalProfileId },
            },
            create: { userId, professionalProfileId },
            update: {},
        });
    }

    async remove(userId: string, professionalProfileId: string): Promise<void> {
        await this.prisma.favorite.deleteMany({
            where: { userId, professionalProfileId },
        });
    }

    async findProfessionalIdsByUserId(userId: string): Promise<string[]> {
        const list = await this.prisma.favorite.findMany({
            where: { userId },
            select: { professionalProfileId: true },
        });
        return list.map(f => f.professionalProfileId);
    }
}
