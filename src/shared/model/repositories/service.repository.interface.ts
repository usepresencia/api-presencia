import type { ServiceEntity } from '@/shared/model/entities/service.entity';

/**
 * Contrato de repositório de serviço (Model / Domain).
 * A implementação em infraestrutura usa Prisma.
 */
export interface IServiceRepository {
    findById(id: string): Promise<ServiceEntity | null>;

    findManyByTenantId(tenantId: string): Promise<ServiceEntity[]>;

    findByProfessionalId(professionalProfileId: string): Promise<ServiceEntity[]>;

    findByIdAndProfessionalId(
        id: string,
        professionalProfileId: string,
    ): Promise<ServiceEntity | null>;

    save(entity: ServiceEntity): Promise<void>;
}
