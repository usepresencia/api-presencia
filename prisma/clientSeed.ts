import { PrismaClient, Prisma } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { buildDefaultAssistantProfileCreateInput } from '../src/presencia/application/personality/default-assistant-profile.factory';

const connectionString = `${process.env.DATABASE_URL}`;

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const D = (n: number | string) => new Prisma.Decimal(n);

// Ponto base
// Rua Guarani, 1299 - Centro, Toledo - PR, 85900-190
const baseLat = -24.7269;
const baseLng = -53.7432;

// Gera um raio de pontos dentro de ~20km
function around(lat: number, lng: number, kmNorth: number, kmEast: number) {
    // 1 grau lat ~ 111 km
    const dLat = kmNorth / 111;
    // 1 grau lng ~ 111 km * cos(lat)
    const dLng = kmEast / (111 * Math.cos((lat * Math.PI) / 180));
    return { lat: lat + dLat, lng: lng + dLng };
}

/** Ignora erro P2021 (tabela não existe) para permitir seed com ou sem migrations da nova arquitetura. */
async function ignoreTableNotExist<T>(fn: () => Promise<T>): Promise<T | void> {
    try {
        return await fn();
    } catch (e: unknown) {
        const code = e && typeof e === 'object' && 'code' in e ? (e as { code: string }).code : '';
        if (code === 'P2021') return;
        throw e;
    }
}

/** Retorna true se a tabela Appointment tiver a coluna contactId (schema novo). */
async function appointmentHasContactId(): Promise<boolean> {
    const r = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Appointment' AND column_name = 'contactId'
  `;
    return r.length > 0;
}

function seedCuid(): string {
    return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 11);
}

async function main() {
    console.log('🌱 Seeding database...');

    // Limpa tudo (DEV ONLY) – ordem respeitando FKs. Tabelas da nova arquitetura com ignoreTableNotExist.
    await ignoreTableNotExist(() => prisma.notificationDelivery.deleteMany());
    await ignoreTableNotExist(() => prisma.triggerTask.deleteMany());
    await ignoreTableNotExist(() => prisma.domainEvent.deleteMany());
    await prisma.favorite.deleteMany();
    await prisma.review.deleteMany();
    await prisma.appointment.deleteMany();
    await prisma.professionalAvailability.deleteMany();
    await prisma.service.deleteMany();
    await prisma.address.deleteMany();
    await ignoreTableNotExist(() => (prisma as any).calendarBlock.deleteMany());
    await ignoreTableNotExist(() => (prisma as any).googleCalendarConnection.deleteMany());
    await prisma.professionalProfile.deleteMany();
    await prisma.message.deleteMany();
    await ignoreTableNotExist(() => prisma.conversationState.deleteMany());
    await prisma.conversation.deleteMany();
    await prisma.contactLink.deleteMany();
    await ignoreTableNotExist(() => prisma.contactBehaviorSnapshot.deleteMany());
    await prisma.contact.deleteMany();
    await ignoreTableNotExist(() => prisma.assistantProfileToneAdjustment.deleteMany());
    await ignoreTableNotExist(() => prisma.assistantProfileIntentMode.deleteMany());
    await prisma.assistantProfile.deleteMany();
    await prisma.whatsAppConnection.deleteMany();
    await prisma.platformAccess.deleteMany();
    await prisma.membership.deleteMany();
    await prisma.entitlement.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.automationActivityEvent.deleteMany();
    await prisma.tenant.deleteMany();
    await ignoreTableNotExist(() => (prisma as any).userNotificationPreferences.deleteMany());
    await prisma.user.deleteMany();

    // ---------
    // Tenant
    // ---------
    const owner = await prisma.user.create({
        data: {
            firebaseUid: 'GMWbs28tGsR7KAfIOBWhk5ZAlHq1',
            name: 'Dev Owner',
            email: 'suporte@presencia.com.br',
            avatarUrl: null,
            phone: '+5545999990000',
            isFounder: true,
        },
    });

    const tenant = await prisma.tenant.create({
        data: {
            name: 'Presencia Demo Toledo',
            slug: 'presencia-demo-toledo',
            ownerUserId: owner.id,
        },
    });

    // Plano básico
    await prisma.entitlement.create({
        data: {
            tenantId: tenant.id,
            isActive: true,
            plan: 'essential',
            features: JSON.stringify({
                nearby: true,
                favorites: true,
                reviews: true,
                services: true,
            }),
        },
    });

    // Membership do owner
    await prisma.membership.create({
        data: {
            tenantId: tenant.id,
            userId: owner.id,
            role: 'ADMIN',
            isActive: true,
            joinedAt: new Date(),
        },
    });

    await ignoreTableNotExist(() =>
        (prisma as any).userNotificationPreferences.upsert({
            where: { userId: owner.id },
            create: {
                userId: owner.id,
                receiveRemindersOnConfirm: true,
                receiveEventStatusNotifications: true,
            },
            update: {},
        }),
    );

    // Utilizador plataforma (INTERNAL_ADMIN) – mesmo owner para testar GET /platform/tenants,
    // acesso a qualquer tenant e o painel administrador (web-admin-console)
    await prisma.platformAccess.create({
        data: {
            userId: owner.id,
            role: 'INTERNAL_ADMIN',
            reason: 'Seed ambiente de teste',
        },
    });

    // -----------
    // Usuário CLIENT
    // -----------
    const client = await prisma.user.create({
        data: {
            firebaseUid: 'firebase_uid_client_dev',
            name: 'Cliente Demo',
            email: 'cliente@dev.presencia.com',
            avatarUrl: null,
            phone: '+5545999991111',
            isFounder: false,
        },
    });

    await prisma.membership.create({
        data: {
            tenantId: tenant.id,
            userId: client.id,
            role: 'CLIENT',
            isActive: true,
            joinedAt: new Date(),
        },
    });

    await ignoreTableNotExist(() =>
        (prisma as any).userNotificationPreferences.upsert({
            where: { userId: client.id },
            create: {
                userId: client.id,
                receiveRemindersOnConfirm: true,
                receiveEventStatusNotifications: true,
            },
            update: {},
        }),
    );

    // -----------
    // Profissionais (ProfessionalProfile)
    // -----------
    // A ideia aqui é: cada profissional é um User + um ProfessionalProfile dentro do tenant
    const professionalsSeed = [
        {
            firebaseUid: '9fxrCQltMpeUk40UyBnnlLVnw2l2',
            userName: 'Joana Doe',
            email: 'joana@dev.presencia.com',
            phone: '+5545999992222',
            displayName: 'Joana Doe',
            roleTitle: 'Designer de unhas',
            badgeText: 'Em Destaque',
            isSponsor: true,
            photoUrl:
                'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=200',
            location: around(baseLat, baseLng, 2.2, 1.1),
            establishment: 'Studio Joana',
            services: [
                {
                    name: 'Manicure Completa',
                    description: 'Cuticulagem + esmaltação impecável, acabamento premium.',
                    durationMinutes: 60,
                    price: 85.0,
                    imageUrl: null,
                },
                {
                    name: 'Alongamento em Gel',
                    description: 'Unhas em gel com formato personalizado e alta durabilidade.',
                    durationMinutes: 120,
                    price: 220.0,
                    imageUrl: null,
                },
            ],
        },
        {
            firebaseUid: 'firebase_uid_prof_alice',
            userName: 'Alice Doe',
            email: 'alice@dev.presencia.com',
            phone: '+5545999993333',
            displayName: 'Alice Doe',
            roleTitle: 'Cabeleireira',
            badgeText: 'Novo',
            isSponsor: true,
            photoUrl:
                'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&q=80&w=200',
            location: around(baseLat, baseLng, -3.5, 4.0),
            establishment: 'Espaço Alice Hair',
            services: [
                {
                    name: 'Corte Feminino',
                    description:
                        'Corte alinhado ao seu estilo + finalização (escova ou modelagem).',
                    durationMinutes: 50,
                    price: 90.0,
                    imageUrl: null,
                },
                {
                    name: 'Escova + Hidratação',
                    description: 'Tratamento hidratante + escova com brilho e redução de frizz.',
                    durationMinutes: 70,
                    price: 120.0,
                    imageUrl: null,
                },
            ],
        },
        {
            firebaseUid: 'firebase_uid_prof_sophia',
            userName: 'Sophia Smith',
            email: 'sophia@dev.presencia.com',
            phone: '+5545999994444',
            displayName: 'Sophia Smith',
            roleTitle: 'Maquiadora',
            badgeText: 'Popular',
            isSponsor: false,
            photoUrl:
                'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&q=80&w=200',
            location: around(baseLat, baseLng, 6.0, -2.5),
            establishment: 'Beauty Room Sophia',
            services: [
                {
                    name: 'Maquiagem Social',
                    description: 'Maquiagem para o dia a dia',
                    durationMinutes: 45,
                    price: 70.0,
                    imageUrl: null,
                },
                {
                    name: 'Maquiagem para Evento',
                    description:
                        'Make mais elaborada, resistente e fotogênica (ideal para festas).',
                    durationMinutes: 75,
                    price: 150.0,
                    imageUrl: null,
                },
            ],
        },
    ];

    for (const [index, p] of professionalsSeed.entries()) {
        const user = await prisma.user.create({
            data: {
                firebaseUid: p.firebaseUid,
                name: p.userName,
                email: p.email,
                avatarUrl: p.photoUrl,
                phone: p.phone,
                isFounder: false,
            },
        });

        await prisma.membership.create({
            data: {
                tenantId: tenant.id,
                userId: user.id,
                role: 'PROFESSIONAL',
                isActive: true,
                joinedAt: new Date(),
            },
        });

        const profile = await prisma.professionalProfile.create({
            data: {
                tenantId: tenant.id,
                userId: user.id,
                displayName: p.displayName,
                photoUrl: p.photoUrl,
                roleTitle: p.roleTitle,
                bio: `Atendimento em ${p.establishment}. Agenda inteligente, zero enrolação.`,
                isSponsor: p.isSponsor,
                isHomeService: true,
                isInPerson: true,
                isVerified: true,
                allowOverrun: index === 0,
                badgeText: p.badgeText,
                shareProfileUrl: null,
                portfolioImageUrls: JSON.stringify([]),
                ratingAvg: 4.8,
                reviewCount: 0,
            },
        });

        // Endereço do profissional
        await prisma.address.create({
            data: {
                professionalProfileId: profile.id,
                label: p.establishment,
                street: 'Rua (Seed)',
                number: 'S/N',
                neighborhood: 'Toledo (Seed)',
                city: 'Toledo',
                state: 'PR',
                country: 'BR',
                lat: D(p.location.lat),
                lng: D(p.location.lng),
                isPrimary: true,
            },
        });

        // Disponibilidade padrão (seg-sex): duas janelas por dia (manhã + tarde com almoço)
        for (const dow of [1, 2, 3, 4, 5, 6]) {
            await prisma.professionalAvailability.create({
                data: {
                    professionalProfileId: profile.id,
                    dayOfWeek: dow,
                    startTime: '09:00',
                    endTime: '12:00',
                },
            });
            await prisma.professionalAvailability.create({
                data: {
                    professionalProfileId: profile.id,
                    dayOfWeek: dow,
                    startTime: '13:30',
                    endTime: '18:00',
                },
            });
        }

        // Serviços com descrição ✅
        await prisma.service.createMany({
            data: p.services.map(s => ({
                tenantId: tenant.id,
                professionalProfileId: profile.id,
                name: s.name,
                description: s.description,
                durationMinutes: s.durationMinutes,
                price: D(s.price),
                imageUrl: s.imageUrl,
                isActive: true,
            })),
        });
    }

    // Favorites (client favorita 2 pros) – orderBy para Joana ser sempre profiles[0]
    const profiles = await prisma.professionalProfile.findMany({
        where: { tenantId: tenant.id },
        orderBy: { createdAt: 'asc' },
    });

    if (profiles.length >= 2) {
        await prisma.favorite.createMany({
            data: [
                { userId: client.id, professionalProfileId: profiles[0].id },
                { userId: client.id, professionalProfileId: profiles[1].id },
            ],
        });
    }

    // -----------
    // Presencia: perfil do assistente e conversas (canal app, clientIdentifier = userId do cliente)
    // -----------
    await prisma.assistantProfile.create({
        data: buildDefaultAssistantProfileCreateInput(tenant.id),
    });

    const conversation = await prisma.conversation.create({
        data: {
            tenantId: tenant.id,
            clientIdentifier: client.id,
            autoReplyEnabled: true,
        },
    });

    await prisma.message.createMany({
        data: [
            {
                conversationId: conversation.id,
                sender: 'client',
                channel: 'app',
                contentText: 'Olá, gostaria de agendar uma manicure.',
            },
            {
                conversationId: conversation.id,
                sender: 'presencia',
                channel: 'app',
                contentText: 'Olá! Posso ajudar. Tem preferência de profissional ou data?',
            },
            {
                conversationId: conversation.id,
                sender: 'client',
                channel: 'app',
                contentText: 'Com a Joana, na próxima semana.',
            },
        ],
    });

    // -----------
    // Contatos e conversas WhatsApp (tenant Joana) – tela de contatos e Presencia
    // -----------
    const lastMessageAt = new Date();

    const contact1 = await prisma.contact.create({
        data: {
            tenantId: tenant.id,
            phoneE164: client.phone ?? '+5545999991111',
            name: 'Cliente Demo',
            source: 'whatsapp',
            stage: 'customer',
            lastMessageAt,
            lastInboundAt: lastMessageAt,
        },
    });

    await prisma.contactLink.create({
        data: {
            tenantId: tenant.id,
            contactId: contact1.id,
            userId: client.id,
            linkedBy: 'AUTO_PHONE',
        },
    });

    const convWhatsApp1 = await prisma.conversation.create({
        data: {
            tenantId: tenant.id,
            clientIdentifier: contact1.phoneE164!,
            contactId: contact1.id,
            autoReplyEnabled: true,
        },
    });

    await prisma.message.createMany({
        data: [
            {
                conversationId: convWhatsApp1.id,
                sender: 'client',
                channel: 'whatsapp',
                contentText: 'Oi, quero agendar.',
            },
            {
                conversationId: convWhatsApp1.id,
                sender: 'presencia',
                channel: 'whatsapp',
                contentText: 'Olá! Em que data você prefere?',
            },
        ],
    });

    const contact2 = await prisma.contact.create({
        data: {
            tenantId: tenant.id,
            phoneE164: '+5545988887777',
            name: 'Maria Silva',
            source: 'whatsapp',
            stage: 'engaged',
            lastMessageAt,
            lastInboundAt: lastMessageAt,
        },
    });

    const convWhatsApp2 = await prisma.conversation.create({
        data: {
            tenantId: tenant.id,
            clientIdentifier: contact2.phoneE164!,
            contactId: contact2.id,
            autoReplyEnabled: true,
        },
    });

    await prisma.message.createMany({
        data: [
            {
                conversationId: convWhatsApp2.id,
                sender: 'client',
                channel: 'whatsapp',
                contentText: 'Bom dia',
            },
            {
                conversationId: convWhatsApp2.id,
                sender: 'presencia',
                channel: 'whatsapp',
                contentText: 'Bom dia! Como posso ajudar?',
            },
            {
                conversationId: convWhatsApp2.id,
                sender: 'client',
                channel: 'whatsapp',
                contentText: 'Quero horário com a Joana',
            },
        ],
    });

    const contact3 = await prisma.contact.create({
        data: {
            tenantId: tenant.id,
            phoneE164: '+5545977776666',
            name: null,
            source: 'whatsapp',
            stage: 'new',
            lastMessageAt,
            lastInboundAt: lastMessageAt,
        },
    });

    const convWhatsApp3 = await prisma.conversation.create({
        data: {
            tenantId: tenant.id,
            clientIdentifier: contact3.phoneE164!,
            contactId: contact3.id,
            autoReplyEnabled: true,
        },
    });

    await prisma.message.create({
        data: {
            conversationId: convWhatsApp3.id,
            sender: 'client',
            channel: 'whatsapp',
            contentText: 'Oi, ainda têm vaga hoje?',
        },
    });

    // Conexão WhatsApp mock: em produção isso vem do Embedded Signup real na Meta,
    // mas sem ela a tela de Configurações > WhatsApp fica vazia em dev local.
    const seededWhatsAppConnection = await prisma.whatsAppConnection.create({
        data: {
            tenantId: tenant.id,
            phoneNumberId: 'seed-phone-number-id',
            whatsAppBusinessAccountId: 'seed-waba-id',
            connectionType: 'coex',
            phoneNumberMasked: '+55 45 9999-0000',
            displayName: 'Studio Joana - WhatsApp',
            isDefault: true,
            status: 'connected',
            detectedMode: 'coexistence',
            canReceive: true,
            canSendBusinessInitiated: true,
            lastHealthCheckAt: new Date(),
            qualityRating: 'YELLOW',
            businessVerificationStatus: 'verified',
            messagingLimitTier: 'TIER_1K',
            conversationsUsedToday: 47,
            usageCheckedAt: new Date(),
        },
    });

    // Snapshot de "ontem" pra exercitar a tendência (qualidade caiu de Alta pra
    // Média, uso de mensagens subiu ~18%) sem precisar esperar o cron rodar.
    const snapshotYesterday = new Date();
    snapshotYesterday.setDate(snapshotYesterday.getDate() - 1);
    snapshotYesterday.setHours(3, 0, 0, 0);
    await prisma.whatsAppHealthSnapshot.create({
        data: {
            connectionId: seededWhatsAppConnection.id,
            qualityRating: 'GREEN',
            messagingLimitTier: 'TIER_1K',
            conversationsUsedToday: 40,
            capturedAt: snapshotYesterday,
        },
    });

    // -----------
    // Appointments (cliente <-> profissional) para testar listagem, próximo, cancelar e dashboard (stats, upcoming, recent)
    // -----------
    const joanaProfile = profiles[0];
    const firstService = await prisma.service.findFirst({
        where: { tenantId: tenant.id, professionalProfileId: joanaProfile.id },
    });

    const now = new Date();
    // Usa setUTCHours para garantir que os horários são relativos à meia-noite UTC,
    // consistente com buildBusyWindows e minutesToIsoDate que operam em UTC.
    const oneDayAgo = new Date(now);
    oneDayAgo.setDate(oneDayAgo.getDate() - 1);
    oneDayAgo.setUTCHours(14, 0, 0, 0);
    const twoDaysAgo = new Date(now);
    twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
    twoDaysAgo.setUTCHours(9, 0, 0, 0);
    const fiveDaysAgo = new Date(now);
    fiveDaysAgo.setDate(fiveDaysAgo.getDate() - 5);
    fiveDaysAgo.setUTCHours(11, 0, 0, 0);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setUTCHours(10, 0, 0, 0);
    const inThreeDays = new Date(now);
    inThreeDays.setDate(inThreeDays.getDate() + 3);
    inThreeDays.setUTCHours(16, 0, 0, 0);
    const nextWeek = new Date(now);
    nextWeek.setDate(nextWeek.getDate() + 7);
    nextWeek.setUTCHours(14, 30, 0, 0);

    if (firstService) {
        const useContactId = await appointmentHasContactId();
        const base = {
            tenantId: tenant.id,
            professionalProfileId: joanaProfile.id,
            serviceId: firstService.id,
            serviceNameSnapshot: firstService.name,
            serviceDurationSnapshot: firstService.durationMinutes,
            servicePriceSnapshot: firstService.price,
            professionalNameSnapshot: joanaProfile.displayName,
            addressSnapshot: 'Rua (Seed) S/N, Toledo',
        };

        if (useContactId) {
            const baseAppointment = { ...base, contactId: contact1.id };
            await prisma.appointment.create({
                data: {
                    ...baseAppointment,
                    dateTime: fiveDaysAgo,
                    status: 'cancelled',
                    notes: 'Cliente remarcou',
                    cancellationReason: 'Cliente solicitou remarcação',
                },
            });
            await prisma.appointment.create({
                data: {
                    ...baseAppointment,
                    dateTime: twoDaysAgo,
                    status: 'finalized',
                    notes: 'Atendimento realizado',
                },
            });
            await prisma.appointment.create({
                data: {
                    ...baseAppointment,
                    dateTime: oneDayAgo,
                    status: 'finalized',
                    notes: 'Atendimento realizado (avaliação pendente)',
                },
            });
            await prisma.appointment.create({
                data: {
                    ...baseAppointment,
                    dateTime: tomorrow,
                    status: 'confirmed',
                    notes: 'Seed teste',
                },
            });
            await prisma.appointment.create({
                data: { ...baseAppointment, dateTime: inThreeDays, status: 'pending' },
            });
            await prisma.appointment.create({
                data: { ...baseAppointment, dateTime: nextWeek, status: 'pending' },
            });
        } else {
            // Schema antigo: Appointment tem clientUserId em vez de contactId
            const nowIso = new Date().toISOString();
            const rows: Array<{
                dateTime: Date;
                status: string;
                notes?: string;
                cancellationReason?: string;
            }> = [
                {
                    dateTime: fiveDaysAgo,
                    status: 'cancelled',
                    notes: 'Cliente remarcou',
                    cancellationReason: 'Cliente solicitou remarcação',
                },
                { dateTime: twoDaysAgo, status: 'finalized', notes: 'Atendimento realizado' },
                { dateTime: tomorrow, status: 'confirmed', notes: 'Seed teste' },
                { dateTime: inThreeDays, status: 'pending' },
                { dateTime: nextWeek, status: 'pending' },
            ];
            for (const row of rows) {
                await prisma.$executeRaw`
          INSERT INTO "Appointment" (
            id, "tenantId", "clientUserId", "professionalProfileId", "serviceId", "dateTime", status,
            "serviceNameSnapshot", "serviceDurationSnapshot", "servicePriceSnapshot", "professionalNameSnapshot",
            "addressSnapshot", notes, "cancellationReason", "createdAt", "updatedAt"
          ) VALUES (
            ${seedCuid()}, ${tenant.id}, ${client.id}, ${joanaProfile.id}, ${firstService.id}, ${row.dateTime}, ${row.status}::"AppointmentStatus",
            ${base.serviceNameSnapshot}, ${base.serviceDurationSnapshot}, ${base.servicePriceSnapshot}, ${base.professionalNameSnapshot},
            ${base.addressSnapshot}, ${row.notes ?? null}, ${row.cancellationReason ?? null}, ${nowIso}::timestamp, ${nowIso}::timestamp
          )
        `;
            }
        }

        // Review do agendamento finalizado (resposta GET /professional/me/reviews é anônima)
        const finalizedAppointment = await prisma.appointment.findFirst({
            where: {
                tenantId: tenant.id,
                professionalProfileId: joanaProfile.id,
                status: 'finalized',
            },
        });
        if (finalizedAppointment) {
            await prisma.review.create({
                data: {
                    tenantId: tenant.id,
                    appointmentId: finalizedAppointment.id,
                    professionalProfileId: joanaProfile.id,
                    contactId: contact1.id,
                    userId: client.id,
                    rating: 5,
                    comment: 'Atendimento excelente, super recomendo!',
                    likeCount: 0,
                },
            });
        }

        // Avaliação do profissional para o cliente (sinal): apenas para o primeiro finalizado,
        // deixando o outro como "pendente" para GET /professional/me/pending-client-reviews
        if (useContactId) {
            const finalizedForSignal = await prisma.appointment.findFirst({
                where: {
                    tenantId: tenant.id,
                    professionalProfileId: joanaProfile.id,
                    status: 'finalized',
                },
                orderBy: { dateTime: 'asc' },
            });
            if (finalizedForSignal) {
                await ignoreTableNotExist(() =>
                    prisma.domainEvent.create({
                        data: {
                            tenantId: tenant.id,
                            contactId: contact1.id,
                            appointmentId: finalizedForSignal.id,
                            type: 'PROFESSIONAL_SIGNAL',
                            occurredAt: new Date(),
                            payload: {
                                signals: ['on_time', 'great_client'],
                                appointmentStatus: 'finalized',
                            },
                            source: 'PROFESSIONAL',
                        },
                    }),
                );
            }
        }
    }

    // -----------
    // Automation activity (card Minha recepção) – eventos para a Joana
    // -----------
    const automationNow = new Date();
    const automationOneHourAgo = new Date(automationNow.getTime() - 60 * 60 * 1000);
    const automationThreeHoursAgo = new Date(automationNow.getTime() - 3 * 60 * 60 * 1000);
    const automationYesterday = new Date(automationNow);
    automationYesterday.setDate(automationYesterday.getDate() - 1);
    automationYesterday.setUTCHours(14, 30, 0, 0);
    const automationTwoDaysAgo = new Date(automationNow);
    automationTwoDaysAgo.setDate(automationTwoDaysAgo.getDate() - 2);
    automationTwoDaysAgo.setUTCHours(10, 15, 0, 0);

    await prisma.automationActivityEvent.createMany({
        data: [
            {
                tenantId: tenant.id,
                professionalProfileId: joanaProfile.id,
                occurredAt: automationOneHourAgo,
                description: 'Presencia confirmou agendamento para Cliente Demo (app)',
                channel: 'app',
            },
            {
                tenantId: tenant.id,
                professionalProfileId: joanaProfile.id,
                occurredAt: automationThreeHoursAgo,
                description: 'Presencia sugeriu novo horário para Cliente Demo (conflito)',
                channel: 'app',
            },
            {
                tenantId: tenant.id,
                professionalProfileId: joanaProfile.id,
                occurredAt: automationYesterday,
                description: 'Presencia criou agendamento para Cliente Demo (Manicure Completa)',
                channel: 'app',
            },
            {
                tenantId: tenant.id,
                professionalProfileId: joanaProfile.id,
                occurredAt: automationTwoDaysAgo,
                description: 'Presencia cancelou agendamento a pedido do cliente',
                channel: 'app',
            },
            {
                tenantId: tenant.id,
                professionalProfileId: joanaProfile.id,
                occurredAt: new Date(automationTwoDaysAgo.getTime() - 2 * 60 * 60 * 1000),
                description: 'Presencia respondeu dúvida sobre horários disponíveis',
                channel: 'app',
            },
        ],
    });

    // -----------
    // Métricas Presencia (GET /presencia/metrics): DomainEvent e TriggerTask nos últimos 30 dias
    // (ignorado se as tabelas não existirem, ex.: DB sem migrations Presencia)
    // -----------
    const metricsNow = new Date();
    const metricsThirtyDaysAgo = new Date(metricsNow.getTime() - 30 * 24 * 60 * 60 * 1000);
    const contactIdForMetrics = contact1?.id ?? null;

    await ignoreTableNotExist(() =>
        prisma.domainEvent.createMany({
            data: [
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'APPOINTMENT_CREATED',
                    occurredAt: metricsThirtyDaysAgo,
                    payload: {},
                    source: 'PRESENCIA',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'APPOINTMENT_CREATED',
                    occurredAt: new Date(metricsNow.getTime() - 20 * 24 * 60 * 60 * 1000),
                    payload: {},
                    source: 'APP',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'APPOINTMENT_CREATED',
                    occurredAt: new Date(metricsNow.getTime() - 10 * 24 * 60 * 60 * 1000),
                    payload: {},
                    source: 'PRESENCIA',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'APPOINTMENT_COMPLETED',
                    occurredAt: new Date(metricsNow.getTime() - 18 * 24 * 60 * 60 * 1000),
                    payload: {},
                    source: 'PROFESSIONAL',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'APPOINTMENT_COMPLETED',
                    occurredAt: new Date(metricsNow.getTime() - 8 * 24 * 60 * 60 * 1000),
                    payload: {},
                    source: 'PROFESSIONAL',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'APPOINTMENT_NO_SHOW',
                    occurredAt: new Date(metricsNow.getTime() - 15 * 24 * 60 * 60 * 1000),
                    payload: {},
                    source: 'SYSTEM',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'MESSAGE_INBOUND',
                    occurredAt: new Date(metricsNow.getTime() - 5 * 24 * 60 * 60 * 1000),
                    payload: {},
                    source: 'WHATSAPP',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'MESSAGE_INBOUND',
                    occurredAt: new Date(metricsNow.getTime() - 2 * 24 * 60 * 60 * 1000),
                    payload: {},
                    source: 'WHATSAPP',
                },
            ],
        }),
    );

    const triggerUpdatedWeekAgo = new Date(metricsNow.getTime() - 7 * 24 * 60 * 60 * 1000);
    const triggerUpdatedTwoWeeksAgo = new Date(metricsNow.getTime() - 14 * 24 * 60 * 60 * 1000);
    await ignoreTableNotExist(() =>
        prisma.triggerTask.createMany({
            data: [
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'REMINDER_24H',
                    scheduledFor: triggerUpdatedWeekAgo,
                    status: 'DONE',
                    updatedAt: triggerUpdatedWeekAgo,
                    idempotencyKey: 'SEED_METRICS_REM24_1',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'REMINDER_2H',
                    scheduledFor: triggerUpdatedWeekAgo,
                    status: 'DONE',
                    updatedAt: triggerUpdatedWeekAgo,
                    idempotencyKey: 'SEED_METRICS_REM2_1',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'ACTIVE_CONFIRMATION',
                    scheduledFor: triggerUpdatedTwoWeeksAgo,
                    status: 'DONE',
                    updatedAt: triggerUpdatedTwoWeeksAgo,
                    idempotencyKey: 'SEED_METRICS_CONF_1',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'ACTIVE_CONFIRMATION',
                    scheduledFor: triggerUpdatedTwoWeeksAgo,
                    status: 'FAILED',
                    updatedAt: triggerUpdatedTwoWeeksAgo,
                    idempotencyKey: 'SEED_METRICS_CONF_2',
                },
                {
                    tenantId: tenant.id,
                    contactId: contactIdForMetrics,
                    type: 'POST_VISIT_FEEDBACK',
                    scheduledFor: triggerUpdatedWeekAgo,
                    status: 'DONE',
                    updatedAt: triggerUpdatedWeekAgo,
                    idempotencyKey: 'SEED_METRICS_FB_1',
                },
            ],
        }),
    );

    // -----------
    // Segundo tenant (pro) para testar multi-tenant e Presencia level 2
    // -----------
    const tenant2 = await prisma.tenant.create({
        data: {
            name: 'Studio Pro Demo',
            slug: 'studio-pro-demo',
            ownerUserId: owner.id,
        },
    });
    await prisma.entitlement.create({
        data: {
            tenantId: tenant2.id,
            isActive: true,
            plan: 'pro',
            features: JSON.stringify({
                nearby: true,
                favorites: true,
                reviews: true,
                services: true,
                presenciaLevel: 2,
            }),
        },
    });
    await prisma.membership.create({
        data: {
            tenantId: tenant2.id,
            userId: owner.id,
            role: 'ADMIN',
            isActive: true,
            joinedAt: new Date(),
        },
    });
    await prisma.membership.create({
        data: {
            tenantId: tenant2.id,
            userId: client.id,
            role: 'CLIENT',
            isActive: true,
            joinedAt: new Date(),
        },
    });

    console.log('✅ Seed finalizado!');
    console.log({
        tenantId: tenant.id,
        tenant2Id: tenant2.id,
        ownerId: owner.id,
        clientId: client.id,
        professionals: profiles.length,
        conversationId: conversation.id,
        platformAccess: 'owner (INTERNAL_ADMIN)',
    });
}

main()
    .catch(e => {
        console.error('❌ Seed error:', e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
