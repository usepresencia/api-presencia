import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IWhatsAppConnectionRepository } from '../../domain/whatsapp-connection.repository.interface';
import type {
    WhatsAppConnectionEntity,
    CreateWhatsAppConnectionData,
    UpdateWhatsAppConnectionData,
} from '../../domain/whatsapp-connection.types';
import { WhatsAppConnectionStatus } from '@prisma/client';

type WhatsAppConnectionRow = {
    id: string;
    tenantId: string;
    phoneNumberId: string;
    whatsAppBusinessAccountId: string;
    accessToken: string;
    connectionType: string;
    phoneNumberMasked: string | null;
    displayName: string | null;
    isDefault: boolean;
    status: string;
    createdAt: Date;
    updatedAt: Date;
};

@Injectable()
export class WhatsAppConnectionPrismaRepository implements IWhatsAppConnectionRepository {
    constructor(private readonly prisma: PrismaService) {}

    async create(data: CreateWhatsAppConnectionData): Promise<WhatsAppConnectionEntity> {
        const row = await this.prisma.whatsAppConnection.create({
            data: {
                tenantId: data.tenantId,
                phoneNumberId: data.phoneNumberId,
                whatsAppBusinessAccountId: data.whatsAppBusinessAccountId,
                accessToken: data.accessToken,
                connectionType: data.connectionType ?? 'embedded_signup',
                phoneNumberMasked: data.phoneNumberMasked ?? null,
                displayName: data.displayName ?? null,
                isDefault: data.isDefault ?? false,
                status: data.status,
            },
        });
        return this.toEntity(row as WhatsAppConnectionRow);
    }

    async findById(id: string): Promise<WhatsAppConnectionEntity | null> {
        const row = await this.prisma.whatsAppConnection.findUnique({
            where: { id },
        });
        return row ? this.toEntity(row as WhatsAppConnectionRow) : null;
    }

    async findByTenantAndId(
        tenantId: string,
        id: string,
    ): Promise<WhatsAppConnectionEntity | null> {
        const row = await this.prisma.whatsAppConnection.findFirst({
            where: { id, tenantId },
        });
        return row ? this.toEntity(row as WhatsAppConnectionRow) : null;
    }

    async findManyByTenantId(tenantId: string): Promise<WhatsAppConnectionEntity[]> {
        const rows = await this.prisma.whatsAppConnection.findMany({
            where: { tenantId },
            orderBy: { createdAt: 'desc' },
        });
        return rows.map((r: WhatsAppConnectionRow) => this.toEntity(r));
    }

    async findDefaultByTenantId(tenantId: string): Promise<WhatsAppConnectionEntity | null> {
        const row = await this.prisma.whatsAppConnection.findFirst({
            where: { tenantId, isDefault: true, status: WhatsAppConnectionStatus.connected },
        });
        return row ? this.toEntity(row as WhatsAppConnectionRow) : null;
    }

    async findByPhoneNumberId(phoneNumberId: string): Promise<WhatsAppConnectionEntity | null> {
        const row = await this.prisma.whatsAppConnection.findFirst({
            where: { phoneNumberId, status: WhatsAppConnectionStatus.connected },
        });
        return row ? this.toEntity(row as WhatsAppConnectionRow) : null;
    }

    async update(
        id: string,
        data: UpdateWhatsAppConnectionData,
    ): Promise<WhatsAppConnectionEntity> {
        const row = await this.prisma.whatsAppConnection.update({
            where: { id },
            data: {
                ...(data.displayName !== undefined && { displayName: data.displayName }),
                ...(data.isDefault !== undefined && { isDefault: data.isDefault }),
                updatedAt: new Date(),
            },
        });
        return this.toEntity(row as WhatsAppConnectionRow);
    }

    async setDefault(tenantId: string, connectionId: string): Promise<void> {
        await this.prisma.$transaction([
            this.prisma.whatsAppConnection.updateMany({
                where: { tenantId },
                data: { isDefault: false, updatedAt: new Date() },
            }),
            this.prisma.whatsAppConnection.update({
                where: { id: connectionId, tenantId },
                data: { isDefault: true, updatedAt: new Date() },
            }),
        ]);
    }

    async delete(id: string): Promise<void> {
        await this.prisma.whatsAppConnection.delete({
            where: { id },
        });
    }

    private toEntity(row: WhatsAppConnectionRow): WhatsAppConnectionEntity {
        return {
            id: row.id,
            tenantId: row.tenantId,
            phoneNumberId: row.phoneNumberId,
            whatsAppBusinessAccountId: row.whatsAppBusinessAccountId,
            accessToken: row.accessToken,
            connectionType: row.connectionType as WhatsAppConnectionEntity['connectionType'],
            phoneNumberMasked: row.phoneNumberMasked,
            displayName: row.displayName,
            isDefault: row.isDefault,
            status: row.status as WhatsAppConnectionEntity['status'],
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
        };
    }
}
