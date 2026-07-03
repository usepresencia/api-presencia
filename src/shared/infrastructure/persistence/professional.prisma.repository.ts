import { Injectable } from '@nestjs/common';
import { ProfessionalProfileEntity } from '@/shared/model/entities/professional-profile.entity';
import type { IProfessionalRepository } from '@/shared/model/repositories/professional.repository.interface';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

@Injectable()
export class ProfessionalPrismaRepository implements IProfessionalRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findById(
        id: string,
        options?: { includeServices?: boolean },
    ): Promise<ProfessionalProfileEntity | null> {
        const professional = await this.prisma.professionalProfile.findUnique({
            where: { id },
            include: { services: options?.includeServices ?? true },
        });
        if (!professional) return null;
        return this.toEntity(professional);
    }

    async findByTenantIdAndUserId(
        tenantId: string,
        userId: string,
    ): Promise<ProfessionalProfileEntity | null> {
        const professional = await this.prisma.professionalProfile.findUnique({
            where: { tenantId_userId: { tenantId, userId } },
            include: { services: true },
        });
        if (!professional) return null;
        return this.toEntity(professional);
    }

    async findMany(filters?: {
        roleTitle?: string;
        tenantId?: string;
        displayName?: string;
        isHomeService?: boolean;
        isInPerson?: boolean;
        take?: number;
    }): Promise<ProfessionalProfileEntity[]> {
        const where: Record<string, unknown> = { isPlatformSupport: false };
        if (filters?.tenantId) where.tenantId = filters.tenantId;
        if (filters?.roleTitle) where.roleTitle = filters.roleTitle;
        if (filters?.displayName)
            where.displayName = { contains: filters.displayName, mode: 'insensitive' };
        if (filters?.isHomeService != null) where.isHomeService = filters.isHomeService;
        if (filters?.isInPerson != null) where.isInPerson = filters.isInPerson;

        const list = await this.prisma.professionalProfile.findMany({
            where,
            take: filters?.take ?? 50,
            include: { services: true },
        });
        return list.map(p => this.toEntity(p));
    }

    async findNearby(
        _lat: number,
        _lng: number,
        _radiusKm: number,
    ): Promise<ProfessionalProfileEntity[]> {
        return [];
    }

    async getRoleTitles(tenantId: string): Promise<string[]> {
        const list = await this.prisma.professionalProfile.findMany({
            where: { tenantId, roleTitle: { not: null } },
            select: { roleTitle: true },
            distinct: ['roleTitle'],
        });
        return list
            .map(r => r.roleTitle)
            .filter((r): r is string => r != null)
            .sort();
    }

    async updateRating(
        professionalProfileId: string,
        ratingAvg: number,
        reviewCount: number,
    ): Promise<void> {
        await this.prisma.professionalProfile.update({
            where: { id: professionalProfileId },
            data: { ratingAvg, reviewCount },
        });
    }

    async createProfile(data: {
        tenantId: string;
        userId: string;
        displayName: string;
        photoUrl?: string | null;
        roleTitle?: string | null;
        bio?: string | null;
    }): Promise<ProfessionalProfileEntity> {
        const created = await this.prisma.professionalProfile.create({
            data: {
                tenantId: data.tenantId,
                userId: data.userId,
                displayName: data.displayName.trim(),
                photoUrl: data.photoUrl ?? null,
                roleTitle: data.roleTitle ?? null,
                bio: data.bio ?? null,
            },
            include: { services: true },
        });
        return this.toEntity(created);
    }

    async updateProfile(
        profileId: string,
        data: Partial<{
            displayName: string;
            photoUrl: string | null;
            roleTitle: string | null;
            bio: string | null;
            isSponsor: boolean;
            isHomeService: boolean;
            isInPerson: boolean;
            allowOverrun: boolean;
            badgeText: string | null;
            shareProfileUrl: string | null;
            portfolioImageUrls: string[];
        }>,
    ): Promise<ProfessionalProfileEntity> {
        const updateData: Record<string, unknown> = {};
        if (data.displayName !== undefined) updateData.displayName = data.displayName.trim();
        if (data.photoUrl !== undefined) updateData.photoUrl = data.photoUrl;
        if (data.roleTitle !== undefined) updateData.roleTitle = data.roleTitle;
        if (data.bio !== undefined) updateData.bio = data.bio;
        if (data.isSponsor !== undefined) updateData.isSponsor = data.isSponsor;
        if (data.isHomeService !== undefined) updateData.isHomeService = data.isHomeService;
        if (data.isInPerson !== undefined) updateData.isInPerson = data.isInPerson;
        if (data.allowOverrun !== undefined) updateData.allowOverrun = data.allowOverrun;
        if (data.badgeText !== undefined) updateData.badgeText = data.badgeText;
        if (data.shareProfileUrl !== undefined) updateData.shareProfileUrl = data.shareProfileUrl;
        if (data.portfolioImageUrls !== undefined)
            updateData.portfolioImageUrls = JSON.stringify(data.portfolioImageUrls);
        const updated = await this.prisma.professionalProfile.update({
            where: { id: profileId },
            data: updateData,
            include: { services: true },
        });
        return this.toEntity(updated);
    }

    private toEntity(p: any): ProfessionalProfileEntity {
        return ProfessionalProfileEntity.fromPersistence({
            id: p.id,
            tenantId: p.tenantId,
            userId: p.userId,
            displayName: p.displayName,
            photoUrl: p.photoUrl,
            roleTitle: p.roleTitle,
            bio: p.bio,
            isSponsor: p.isSponsor,
            isHomeService: p.isHomeService,
            isInPerson: p.isInPerson,
            isVerified: p.isVerified,
            allowOverrun: p.allowOverrun ?? false,
            badgeText: p.badgeText,
            shareProfileUrl: p.shareProfileUrl,
            portfolioImageUrls: p.portfolioImageUrls ?? '[]',
            ratingAvg: Number(p.ratingAvg) || 0,
            reviewCount: p.reviewCount || 0,
            services: (p.services ?? []).map((s: any) => ({
                id: s.id,
                professionalProfileId: s.professionalProfileId,
                tenantId: s.tenantId,
                name: s.name,
                description: s.description,
                durationMinutes: s.durationMinutes,
                price: Number(s.price),
                imageUrl: s.imageUrl,
            })),
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
        });
    }
}
