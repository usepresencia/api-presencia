import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

export interface AddressResponse {
    id: string;
    professionalProfileId: string;
    label: string | null;
    street: string;
    number: string | null;
    complement: string | null;
    neighborhood: string | null;
    city: string;
    state: string;
    zipCode: string | null;
    country: string;
    lat: number | null;
    lng: number | null;
    isPrimary: boolean;
    createdAt: Date;
    updatedAt: Date;
}

export interface CreateAddressDto {
    label?: string | null;
    street: string;
    number?: string | null;
    complement?: string | null;
    neighborhood?: string | null;
    city: string;
    state: string;
    zipCode?: string | null;
    country?: string;
    lat?: number | null;
    lng?: number | null;
    isPrimary?: boolean;
}

export interface UpdateAddressDto {
    label?: string | null;
    street?: string;
    number?: string | null;
    complement?: string | null;
    neighborhood?: string | null;
    city?: string;
    state?: string;
    zipCode?: string | null;
    country?: string;
    lat?: number | null;
    lng?: number | null;
    isPrimary?: boolean;
}

type AddressRow = {
    id: string;
    professionalProfileId: string;
    label: string | null;
    street: string;
    number: string | null;
    complement: string | null;
    neighborhood: string | null;
    city: string;
    state: string;
    zipCode: string | null;
    country: string;
    lat: { toNumber?: () => number } | number | null;
    lng: { toNumber?: () => number } | number | null;
    isPrimary: boolean;
    createdAt: Date;
    updatedAt: Date;
};

@Injectable()
export class ProfessionalAddressesService {
    constructor(private readonly prisma: PrismaService) {}

    async listMyAddresses(professionalProfileId: string): Promise<AddressResponse[]> {
        const list = await this.prisma.address.findMany({
            where: { professionalProfileId },
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        });
        return list.map((a: AddressRow) => this.toResponse(a));
    }

    async createAddress(
        professionalProfileId: string,
        dto: CreateAddressDto,
    ): Promise<AddressResponse> {
        const isPrimary = dto.isPrimary ?? false;
        if (isPrimary) {
            await this.prisma.address.updateMany({
                where: { professionalProfileId },
                data: { isPrimary: false },
            });
        }
        const created = await this.prisma.address.create({
            data: {
                professionalProfileId,
                label: dto.label ?? null,
                street: dto.street.trim(),
                number: dto.number?.trim() ?? null,
                complement: dto.complement?.trim() ?? null,
                neighborhood: dto.neighborhood?.trim() ?? null,
                city: dto.city.trim(),
                state: dto.state.trim(),
                zipCode: dto.zipCode?.trim() ?? null,
                country: dto.country?.trim() ?? 'BR',
                lat: dto.lat ?? null,
                lng: dto.lng ?? null,
                isPrimary,
            },
        });
        return this.toResponse(created as AddressRow);
    }

    async updateAddress(
        professionalProfileId: string,
        addressId: string,
        dto: UpdateAddressDto,
    ): Promise<AddressResponse> {
        const existing = await this.prisma.address.findFirst({
            where: { id: addressId, professionalProfileId },
        });
        if (!existing) {
            throw new NotFoundException('Endereço não encontrado');
        }
        if (dto.isPrimary === true) {
            await this.prisma.address.updateMany({
                where: { professionalProfileId },
                data: { isPrimary: false },
            });
        }
        const updated = await this.prisma.address.update({
            where: { id: addressId },
            data: {
                ...(dto.label !== undefined && { label: dto.label }),
                ...(dto.street !== undefined && { street: dto.street.trim() }),
                ...(dto.number !== undefined && { number: dto.number?.trim() ?? null }),
                ...(dto.complement !== undefined && { complement: dto.complement?.trim() ?? null }),
                ...(dto.neighborhood !== undefined && {
                    neighborhood: dto.neighborhood?.trim() ?? null,
                }),
                ...(dto.city !== undefined && { city: dto.city.trim() }),
                ...(dto.state !== undefined && { state: dto.state.trim() }),
                ...(dto.zipCode !== undefined && { zipCode: dto.zipCode?.trim() ?? null }),
                ...(dto.country !== undefined && { country: dto.country.trim() }),
                ...(dto.lat !== undefined && { lat: dto.lat }),
                ...(dto.lng !== undefined && { lng: dto.lng }),
                ...(dto.isPrimary !== undefined && { isPrimary: dto.isPrimary }),
            },
        });
        return this.toResponse(updated as AddressRow);
    }

    async deleteAddress(professionalProfileId: string, addressId: string): Promise<void> {
        const existing = await this.prisma.address.findFirst({
            where: { id: addressId, professionalProfileId },
        });
        if (!existing) {
            throw new NotFoundException('Endereço não encontrado');
        }
        await this.prisma.address.delete({ where: { id: addressId } });
    }

    private toResponse(a: AddressRow): AddressResponse {
        return {
            id: a.id,
            professionalProfileId: a.professionalProfileId,
            label: a.label,
            street: a.street,
            number: a.number,
            complement: a.complement,
            neighborhood: a.neighborhood,
            city: a.city,
            state: a.state,
            zipCode: a.zipCode,
            country: a.country,
            lat: a.lat == null ? null : typeof a.lat === 'number' ? a.lat : Number(a.lat),
            lng: a.lng == null ? null : typeof a.lng === 'number' ? a.lng : Number(a.lng),
            isPrimary: a.isPrimary,
            createdAt: a.createdAt,
            updatedAt: a.updatedAt,
        };
    }
}
