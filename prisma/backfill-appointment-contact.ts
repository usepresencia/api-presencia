/**
 * One-off backfill: set Appointment.contactId from ContactLink(tenantId, clientUserId),
 * or create Contact + ContactLink from User and set contactId.
 * Run after migration 20260220210000_appointment_contact_id and before 20260220220000_appointment_contact_id_final.
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
    console.error('DATABASE_URL is required');
    process.exit(1);
}

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
    const appointments = await prisma.appointment.findMany({
        where: { contactId: null },
        include: { client: true },
    });
    console.log(`Found ${appointments.length} appointments without contactId`);

    for (const apt of appointments) {
        const link = await prisma.contactLink.findUnique({
            where: {
                tenantId_userId: { tenantId: apt.tenantId, userId: apt.clientUserId },
            },
            select: { contactId: true },
        });
        if (link) {
            await prisma.appointment.update({
                where: { id: apt.id },
                data: { contactId: link.contactId },
            });
            continue;
        }

        const user = apt.client;
        if (!user) {
            console.warn(`Appointment ${apt.id}: User ${apt.clientUserId} not found, skipping`);
            continue;
        }
        const normalizedEmail = user.email ? user.email.trim().toLowerCase() : null;
        const phoneE164 = user.phone?.trim().startsWith('+')
            ? user.phone.trim()
            : user.phone
              ? `+${user.phone.replace(/\D/g, '')}`
              : null;

        const existingContact = phoneE164
            ? await prisma.contact.findUnique({
                  where: { tenantId_phoneE164: { tenantId: apt.tenantId, phoneE164 } },
              })
            : null;

        let contactId: string;
        if (existingContact && existingContact.deletedAt == null) {
            contactId = existingContact.id;
        } else if (existingContact && existingContact.deletedAt != null) {
            await prisma.contact.update({
                where: { id: existingContact.id },
                data: {
                    deletedAt: null,
                    source: 'app',
                    name: user.name,
                    email: user.email,
                    normalizedEmail,
                },
            });
            contactId = existingContact.id;
        } else {
            const contact = await prisma.contact.create({
                data: {
                    tenantId: apt.tenantId,
                    name: user.name,
                    email: user.email,
                    normalizedEmail,
                    phoneE164: phoneE164 ?? undefined,
                    source: 'app',
                    stage: 'new',
                },
            });
            contactId = contact.id;
        }

        try {
            await prisma.contactLink.create({
                data: {
                    tenantId: apt.tenantId,
                    contactId,
                    userId: apt.clientUserId,
                    linkedBy: 'BACKFILL',
                },
            });
        } catch {
            // Unique (tenantId, userId) or (tenantId, contactId) - link may already exist
        }
        await prisma.appointment.update({
            where: { id: apt.id },
            data: { contactId },
        });
    }

    const remaining = await prisma.appointment.count({ where: { contactId: null } });
    console.log(`Backfill done. Appointments still without contactId: ${remaining}`);
}

main()
    .then(() => prisma.$disconnect())
    .catch(e => {
        console.error(e);
        prisma.$disconnect();
        process.exit(1);
    });
