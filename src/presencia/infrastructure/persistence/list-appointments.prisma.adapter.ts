import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type {
    IListAppointmentsForTenantPort,
    ListAppointmentsItem,
} from '../../domain/list-appointments.port';

@Injectable()
export class ListAppointmentsPrismaAdapter implements IListAppointmentsForTenantPort {
    constructor(private readonly prisma: PrismaService) {}

    async list(tenantId: string, contactId?: string): Promise<ListAppointmentsItem[]> {
        const where: { tenantId: string; contactId?: string } = { tenantId };
        if (contactId) {
            where.contactId = contactId;
        }
        const list = await this.prisma.appointment.findMany({
            where,
            orderBy: { dateTime: 'desc' },
            take: 20,
            include: { service: true, professionalProfile: true },
        });
        return list.map(a => ({
            id: a.id,
            dateTime: a.dateTime,
            status: a.status,
            serviceName: a.service?.name,
            professionalName: a.professionalProfile?.displayName ?? undefined,
            addressSnapshot: a.addressSnapshot,
        }));
    }
}
