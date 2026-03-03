/**
 * Contrato de repositório de favorito (Model / Domain).
 * A implementação em infraestrutura usa Prisma.
 */
export interface IFavoriteRepository {
    exists(userId: string, professionalProfileId: string): Promise<boolean>;

    add(userId: string, professionalProfileId: string): Promise<void>;

    remove(userId: string, professionalProfileId: string): Promise<void>;

    findProfessionalIdsByUserId(userId: string): Promise<string[]>;
}
