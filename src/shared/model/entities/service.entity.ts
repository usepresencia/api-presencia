import { Money } from '@/shared/model/value-objects/money.vo';

/**
 * Domain entity: Service (service offered by a professional).
 * Rules: non-empty name; positive duration; non-negative price; tenantId required;
 * occupiesSchedule=false means the service is a deadline (ex.: lavagem), not agenda time.
 */
export class ServiceEntity {
    private constructor(
        public readonly id: string,
        public readonly tenantId: string,
        public readonly professionalProfileId: string,
        public readonly name: string,
        public readonly description: string | null,
        public readonly durationMinutes: number,
        public readonly price: Money,
        public readonly imageUrl: string | null,
        public readonly occupiesSchedule: boolean = true,
    ) {}

    static create(params: {
        id: string;
        tenantId: string;
        professionalProfileId: string;
        name: string;
        description?: string | null;
        durationMinutes: number;
        price: number;
        imageUrl?: string | null;
        occupiesSchedule?: boolean;
    }): ServiceEntity {
        const name = params.name?.trim();
        if (!name) throw new Error('Nome do serviço é obrigatório');
        if (!params.tenantId) throw new Error('TenantId é obrigatório');
        if (!params.professionalProfileId) throw new Error('ProfessionalProfileId é obrigatório');
        if (params.durationMinutes <= 0) throw new Error('Duração deve ser positiva');
        const price = Money.create(params.price);
        return new ServiceEntity(
            params.id,
            params.tenantId,
            params.professionalProfileId,
            name,
            params.description ?? null,
            params.durationMinutes,
            price,
            params.imageUrl ?? null,
            params.occupiesSchedule ?? true,
        );
    }

    static fromPersistence(data: {
        id: string;
        tenantId: string;
        professionalProfileId: string;
        name: string;
        description: string | null;
        durationMinutes: number;
        price: number;
        imageUrl: string | null;
        occupiesSchedule?: boolean;
    }): ServiceEntity {
        return new ServiceEntity(
            data.id,
            data.tenantId,
            data.professionalProfileId,
            data.name,
            data.description,
            data.durationMinutes,
            Money.create(Number(data.price)),
            data.imageUrl,
            data.occupiesSchedule ?? true,
        );
    }

    getPriceValue(): number {
        return this.price.getValue();
    }
}
