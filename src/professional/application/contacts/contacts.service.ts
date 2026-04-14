import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ContactStage } from '@prisma/client';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

function normalizeEmail(email: string | null | undefined): string | undefined {
    return email ? email.trim().toLowerCase() : undefined;
}

const contactInclude = {
    conversations: {
        take: 1,
        orderBy: { updatedAt: 'desc' as const },
        include: {
            messages: {
                orderBy: { createdAt: 'desc' as const },
                take: 1,
                select: { contentText: true },
            },
        },
    },
} as const;

export interface ContactListItemDto {
    id: string;
    name: string | null;
    email: string | null;
    phoneE164: string | null;
    avatarUrl: string | null;
    source: string;
    stage: string;
    tags: string[];
    isBlocked: boolean;
    lastMessageAt: string | null;
    conversationId: string | null;
    lastMessagePreview: string | null;
}

export interface ListContactsFilters {
    search?: string;
    stage?: ContactStage;
    tag?: string;
    limit?: number;
    cursor?: string;
}

export interface CreateContactDto {
    name?: string;
    email?: string;
    phoneE164?: string;
    tags?: string[];
    stage?: ContactStage;
}

export interface UpdateContactDto {
    stage?: ContactStage;
    tags?: string[];
    isBlocked?: boolean;
    name?: string;
    email?: string;
}

type ContactListItemRow = {
    id: string;
    name: string | null;
    email: string | null;
    phoneE164: string | null;
    avatarUrl: string | null;
    source: string;
    stage: string;
    tags: string[];
    isBlocked: boolean;
    lastMessageAt: Date | null;
    conversations: Array<{
        id: string;
        messages: Array<{ contentText: string }>;
    }>;
};

@Injectable()
export class ProfessionalContactsService {
    constructor(private readonly prisma: PrismaService) {}

    /** Lista contatos ativos de um tenant com suporte a busca, filtros de stage/tag e paginação por cursor. */
    async list(tenantId: string, filters: ListContactsFilters): Promise<ContactListItemDto[]> {
        const limit = Math.min(100, Math.max(1, filters.limit ?? 20));
        const where: {
            tenantId: string;
            deletedAt: null;
            stage?: ContactStage;
            tags?: { has: string };
            OR?: Array<
                | { name: { contains: string; mode: 'insensitive' } }
                | { phoneE164: { contains: string } }
                | { normalizedEmail: { contains: string } }
            >;
        } = {
            tenantId,
            deletedAt: null,
        };
        if (filters.stage) {
            where.stage = filters.stage;
        }
        if (filters.tag) where.tags = { has: filters.tag };
        if (filters.search?.trim()) {
            const term = filters.search.trim();
            where.OR = [
                { name: { contains: term, mode: 'insensitive' } },
                { phoneE164: { contains: term } },
                { normalizedEmail: { contains: term.toLowerCase() } },
            ];
        }

        const contacts = await this.prisma.contact.findMany({
            where,
            take: limit + 1,
            ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
            orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
            include: contactInclude,
        });

        return contacts.slice(0, limit).map((c: ContactListItemRow) => this.toListItem(c));
    }

    /**
     * Returns the contact if it exists, belongs to the tenant, and is not deleted; otherwise null.
     */
    async findById(tenantId: string, contactId: string): Promise<{ id: string } | null> {
        const contact = await this.prisma.contact.findFirst({
            where: { id: contactId, tenantId, deletedAt: null },
            select: { id: true },
        });
        return contact;
    }

    /**
     * Atualiza campos de um contato existente. E-mail é normalizado (lowercase + trim).
     * @throws NotFoundException se o contato não existir no tenant
     */
    async update(
        tenantId: string,
        contactId: string,
        dto: UpdateContactDto,
    ): Promise<ContactListItemDto> {
        const existing = await this.prisma.contact.findFirst({
            where: { id: contactId, tenantId },
        });
        if (!existing) {
            throw new NotFoundException('Contato não encontrado');
        }

        const data: {
            stage?: ContactStage;
            tags?: string[];
            isBlocked?: boolean;
            name?: string;
            email?: string;
            normalizedEmail?: string;
        } = {};
        if (dto.stage !== undefined) {
            data.stage = dto.stage;
        }
        if (dto.tags !== undefined) data.tags = dto.tags;
        if (dto.isBlocked !== undefined) data.isBlocked = dto.isBlocked;
        if (dto.name !== undefined) data.name = dto.name;
        if (dto.email !== undefined) {
            data.email = dto.email;
            data.normalizedEmail = normalizeEmail(dto.email);
        }

        const updated = await this.prisma.contact.update({
            where: { id: contactId },
            data,
            include: contactInclude,
        });

        return this.toListItem(updated as ContactListItemRow);
    }

    /**
     * Cria um novo contato. Se já existir um contato deletado com o mesmo telefone, restaura-o.
     * @throws ConflictException se já existir um contato ativo com o mesmo telefone
     */
    async create(tenantId: string, dto: CreateContactDto): Promise<ContactListItemDto> {
        const normalizedEmail = normalizeEmail(dto.email);

        if (dto.phoneE164?.trim()) {
            const phoneE164 = dto.phoneE164.trim();
            const existing = await this.prisma.contact.findUnique({
                where: { tenantId_phoneE164: { tenantId, phoneE164 } },
            });
            if (existing) {
                if (existing.deletedAt == null) {
                    throw new ConflictException('Já existe um contato com este telefone');
                }
                const requestedStage = dto.stage ?? existing.stage;
                const stageForRestore = requestedStage === 'inactive' ? 'new' : requestedStage;
                const restored = await this.prisma.contact.update({
                    where: { id: existing.id },
                    data: {
                        deletedAt: null,
                        source: 'manual',
                        name: dto.name ?? existing.name,
                        email: dto.email ?? existing.email,
                        normalizedEmail: normalizedEmail ?? existing.normalizedEmail,
                        tags: dto.tags ?? existing.tags,
                        stage: stageForRestore,
                    },
                    include: contactInclude,
                });
                return this.toListItem(restored as ContactListItemRow);
            }
        }

        const created = await this.prisma.contact.create({
            data: {
                tenantId,
                name: dto.name,
                email: dto.email,
                normalizedEmail: normalizedEmail,
                phoneE164: dto.phoneE164?.trim() || undefined,
                tags: dto.tags ?? [],
                stage: dto.stage ?? 'new',
                source: 'manual',
            },
            include: contactInclude,
        });
        return this.toListItem(created as ContactListItemRow);
    }

    /**
     * Faz soft-delete de um contato (define `deletedAt`).
     * @throws NotFoundException se o contato não existir ou já estiver deletado
     */
    async delete(tenantId: string, contactId: string): Promise<void> {
        const existing = await this.prisma.contact.findFirst({
            where: { id: contactId, tenantId, deletedAt: null },
        });
        if (!existing) {
            throw new NotFoundException('Contato não encontrado');
        }
        await this.prisma.contact.update({
            where: { id: contactId },
            data: { deletedAt: new Date() },
        });
    }

    private toListItem(c: ContactListItemRow): ContactListItemDto {
        const conv = c.conversations[0];
        const lastMsg = conv?.messages[0];
        const preview =
            lastMsg?.contentText != null
                ? lastMsg.contentText.length > 100
                    ? lastMsg.contentText.slice(0, 97) + '...'
                    : lastMsg.contentText
                : null;
        return {
            id: c.id,
            name: c.name,
            email: c.email,
            phoneE164: c.phoneE164,
            avatarUrl: c.avatarUrl,
            source: c.source,
            stage: c.stage,
            tags: c.tags,
            isBlocked: c.isBlocked,
            lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
            conversationId: conv?.id ?? null,
            lastMessagePreview: preview,
        };
    }
}
