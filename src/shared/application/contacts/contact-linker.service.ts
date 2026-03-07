import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

export interface LinkByUserIdentityParams {
    userId: string;
    phone?: string | null;
    email?: string | null;
}

/**
 * Normalizes phone to E164: if it already starts with '+', keep; otherwise prefix '+' after stripping non-digits.
 */
function toPhoneE164(phone: string): string {
    const trimmed = phone.trim();
    if (trimmed.startsWith('+')) return trimmed;
    const digits = trimmed.replace(/\D/g, '');
    return digits ? `+${digits}` : trimmed;
}

@Injectable()
export class ContactLinkerService {
    constructor(private readonly prisma: PrismaService) {}

    /**
     * Returns contactId for (tenantId, userId). If ContactLink exists, returns it; otherwise
     * creates Contact from User and ContactLink, then returns the new contactId.
     */
    async getOrCreateContactIdForUser(tenantId: string, userId: string): Promise<string> {
        const link = await this.prisma.contactLink.findUnique({
            where: { tenantId_userId: { tenantId, userId } },
            select: { contactId: true },
        });
        if (link) return link.contactId;

        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { name: true, email: true, phone: true },
        });
        if (!user) throw new Error(`User ${userId} not found`);

        const normalizedEmail = user.email ? user.email.trim().toLowerCase() : null;
        const phoneE164 = user.phone
            ? user.phone.trim().startsWith('+')
                ? user.phone.trim()
                : `+${user.phone.replace(/\D/g, '')}`
            : null;

        const contact = await this.prisma.contact.create({
            data: {
                tenantId,
                name: user.name,
                email: user.email,
                normalizedEmail,
                phoneE164: phoneE164 || undefined,
                source: 'app',
                stage: 'new',
            },
        });
        await this.prisma.contactLink.create({
            data: { tenantId, contactId: contact.id, userId, linkedBy: 'APP_BOOKING' },
        });
        return contact.id;
    }

    /**
     * Finds Contacts matching user's phone (and optionally email), and creates ContactLink for each
     * (tenantId, contactId, userId) with linkedBy='AUTO_PHONE' or 'AUTO_EMAIL'.
     * Skips tenants where a link already exists for this user.
     */
    async linkByUserIdentity(params: LinkByUserIdentityParams): Promise<void> {
        const { userId, phone, email } = params;
        const normalizedPhone = phone ? toPhoneE164(phone) : null;
        const normalizedEmail = email ? email.trim().toLowerCase() : null;

        if (!normalizedPhone && !normalizedEmail) return;

        const contactsByPhone =
            normalizedPhone != null
                ? await this.prisma.contact.findMany({
                      where: {
                          phoneE164: normalizedPhone,
                          deletedAt: null,
                      },
                      select: { id: true, tenantId: true },
                  })
                : [];

        const contactsByEmail =
            normalizedEmail != null
                ? await this.prisma.contact.findMany({
                      where: {
                          normalizedEmail,
                          deletedAt: null,
                      },
                      select: { id: true, tenantId: true },
                  })
                : [];

        const toLink = new Map<string, { contactId: string; linkedBy: string }>();
        for (const c of contactsByPhone) {
            toLink.set(`${c.tenantId}:${c.id}`, { contactId: c.id, linkedBy: 'AUTO_PHONE' });
        }
        for (const c of contactsByEmail) {
            if (!toLink.has(`${c.tenantId}:${c.id}`)) {
                toLink.set(`${c.tenantId}:${c.id}`, { contactId: c.id, linkedBy: 'AUTO_EMAIL' });
            }
        }

        const existingLinks = await this.prisma.contactLink.findMany({
            where: { userId },
            select: { tenantId: true },
        });
        const linkedTenantIds = new Set(existingLinks.map(l => l.tenantId) as Iterable<string>);

        for (const [key, { contactId, linkedBy }] of toLink) {
            const tenantId = key.split(':')[0];
            if (linkedTenantIds.has(tenantId)) continue;
            try {
                await this.prisma.contactLink.create({
                    data: { tenantId, contactId, userId, linkedBy },
                });
                linkedTenantIds.add(tenantId);
            } catch {
                // Unique (tenantId, userId) or (tenantId, contactId) conflict — skip
            }
        }
    }
}
