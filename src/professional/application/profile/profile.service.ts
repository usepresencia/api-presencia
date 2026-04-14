/**
 * Perfil do profissional: leitura/atualização de GET/PATCH/POST /professional/me.
 * @module professional/application/profile
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Inject, Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import type { IProfessionalRepository } from '@/shared/model/repositories/professional.repository.interface';
import { PROFESSIONAL_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { CloudinaryMediaService } from '@/shared/application/media/cloudinary-media.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

export interface ProfessionalProfileResponse {
    id: string;
    tenantId: string;
    userId: string;
    displayName: string;
    photoUrl: string | null;
    roleTitle: string | null;
    bio: string | null;
    phone: string | null;
    isSponsor: boolean;
    isHomeService: boolean;
    isInPerson: boolean;
    isVerified: boolean;
    allowOverrun: boolean;
    badgeText: string | null;
    shareProfileUrl: string | null;
    portfolioImageUrls: string[];
    ratingAvg: number;
    reviewCount: number;
    createdAt: Date;
    updatedAt: Date;
}

export interface UpdateProfessionalProfileDto {
    displayName?: string;
    photoUrl?: string | null;
    roleTitle?: string | null;
    bio?: string | null;
    isSponsor?: boolean;
    isHomeService?: boolean;
    isInPerson?: boolean;
    allowOverrun?: boolean;
    badgeText?: string | null;
    shareProfileUrl?: string | null;
    portfolioImageUrls?: string[];
}

export interface CreateProfessionalProfileDto {
    displayName: string;
    photoUrl?: string | null;
    roleTitle?: string | null;
    bio?: string | null;
}

@Injectable()
export class ProfessionalProfileService {
    constructor(
        @Inject(PROFESSIONAL_REPOSITORY)
        private readonly professionalRepo: IProfessionalRepository,
        private readonly cloudinaryMedia: CloudinaryMediaService,
        private readonly prisma: PrismaService,
    ) {}

    /**
     * @param tenantId - Tenant context (profile must belong to this tenant).
     * @param professionalProfileId - Profile id.
     * @returns Profile with services, or null if not found or tenant mismatch.
     */
    async getMyProfile(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<ProfessionalProfileResponse | null> {
        const profile = await this.professionalRepo.findById(professionalProfileId, {
            includeServices: true,
        });
        if (!profile || profile.tenantId !== tenantId) return null;
        return this.entityToResponse(profile, await this.getUserPhone(profile.userId));
    }

    async updateMyProfile(
        tenantId: string,
        professionalProfileId: string,
        dto: UpdateProfessionalProfileDto,
    ): Promise<ProfessionalProfileResponse> {
        const existing = await this.professionalRepo.findById(professionalProfileId, {
            includeServices: false,
        });
        if (!existing || existing.tenantId !== tenantId) {
            throw new NotFoundException('Perfil não encontrado');
        }
        if (dto.photoUrl !== undefined && dto.photoUrl !== existing.photoUrl && existing.photoUrl) {
            await this.cloudinaryMedia.deleteByUrl(existing.photoUrl);
        }
        const updated = await this.professionalRepo.updateProfile(professionalProfileId, {
            ...(dto.displayName !== undefined && { displayName: dto.displayName }),
            ...(dto.photoUrl !== undefined && { photoUrl: dto.photoUrl }),
            ...(dto.roleTitle !== undefined && { roleTitle: dto.roleTitle }),
            ...(dto.bio !== undefined && { bio: dto.bio }),
            ...(dto.isSponsor !== undefined && { isSponsor: dto.isSponsor }),
            ...(dto.isHomeService !== undefined && { isHomeService: dto.isHomeService }),
            ...(dto.isInPerson !== undefined && { isInPerson: dto.isInPerson }),
            ...(dto.allowOverrun !== undefined && { allowOverrun: dto.allowOverrun }),
            ...(dto.badgeText !== undefined && { badgeText: dto.badgeText }),
            ...(dto.shareProfileUrl !== undefined && { shareProfileUrl: dto.shareProfileUrl }),
            ...(dto.portfolioImageUrls !== undefined && {
                portfolioImageUrls: dto.portfolioImageUrls,
            }),
        });

        // Propagate photo to the user account if it still has no avatar
        if (dto.photoUrl) {
            await this.prisma.user.updateMany({
                where: { id: updated.userId, avatarUrl: null },
                data: { avatarUrl: dto.photoUrl },
            });
        }

        return this.entityToResponse(updated, await this.getUserPhone(updated.userId));
    }

    async createMyProfile(
        tenantId: string,
        userId: string,
        dto: CreateProfessionalProfileDto,
    ): Promise<ProfessionalProfileResponse> {
        const existing = await this.professionalRepo.findByTenantIdAndUserId(tenantId, userId);
        if (existing) {
            throw new ConflictException('Perfil de profissional já existe neste tenant');
        }
        const displayName = dto.displayName?.trim();
        if (!displayName) {
            throw new ConflictException('displayName é obrigatório');
        }
        const profile = await this.professionalRepo.createProfile({
            tenantId,
            userId,
            displayName,
            photoUrl: dto.photoUrl ?? null,
            roleTitle: dto.roleTitle ?? null,
            bio: dto.bio ?? null,
        });
        return this.entityToResponse(profile, await this.getUserPhone(profile.userId));
    }

    private async getUserPhone(userId: string): Promise<string | null> {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { phone: true },
        });
        return user?.phone ?? null;
    }

    private entityToResponse(
        p: {
            id: string;
            tenantId: string;
            userId: string;
            displayName: string;
            photoUrl: string | null;
            roleTitle: string | null;
            bio: string | null;
            isSponsor: boolean;
            isHomeService: boolean;
            isInPerson: boolean;
            isVerified: boolean;
            allowOverrun: boolean;
            badgeText: string | null;
            shareProfileUrl: string | null;
            portfolioImageUrls: string[];
            ratingAvg: number;
            reviewCount: number;
            createdAt?: Date;
            updatedAt?: Date;
        },
        phone: string | null,
    ): ProfessionalProfileResponse {
        return {
            id: p.id,
            tenantId: p.tenantId,
            userId: p.userId,
            displayName: p.displayName,
            photoUrl: p.photoUrl,
            roleTitle: p.roleTitle,
            bio: p.bio,
            phone,
            isSponsor: p.isSponsor,
            isHomeService: p.isHomeService,
            isInPerson: p.isInPerson,
            isVerified: p.isVerified,
            allowOverrun: p.allowOverrun ?? false,
            badgeText: p.badgeText,
            shareProfileUrl: p.shareProfileUrl,
            portfolioImageUrls: p.portfolioImageUrls ?? [],
            ratingAvg: p.ratingAvg,
            reviewCount: p.reviewCount,
            createdAt: p.createdAt ?? new Date(0),
            updatedAt: p.updatedAt ?? new Date(0),
        };
    }
}
