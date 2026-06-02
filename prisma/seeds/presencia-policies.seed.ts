import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Seed para Presencia Policies
 *
 * Cria políticas padrão de Presencia para tenants de teste.
 * Ideal para desenvolvimento local e testes de integração.
 *
 * @example
 * ```bash
 * npx ts-node prisma/seeds/presencia-policies.seed.ts
 * ```
 */

interface SeedTenant {
    id: string;
    name: string;
    businessContext: string;
    escalationAdminPhone: string;
}

/**
 * Tenants de exemplo para seed
 *
 * Cada um representa um negócio diferente com políticas customizadas.
 */
const SEED_TENANTS: SeedTenant[] = [
    {
        id: 'tenant-clinic-miau',
        name: 'Clínica Veterinária Miau Feliz',
        businessContext:
            'Clínica veterinária especializada em pequenos animais (gatos e cães). Oferecemos consultas, vacinação, cirurgias e cuidados gerais.',
        escalationAdminPhone: '+55 11 98765-4321',
    },
    {
        id: 'tenant-salon-bella',
        name: 'Salão de Beleza Bella Vista',
        businessContext:
            'Salão de beleza completo oferecendo cabelo, maquiagem, unhas e serviços de relaxamento.',
        escalationAdminPhone: '+55 21 99876-5432',
    },
    {
        id: 'tenant-gym-fit',
        name: 'Academia FitCorp',
        businessContext:
            'Academia de ginástica com aulas em grupo, personal training e programas de nutrição.',
        escalationAdminPhone: '+55 85 99999-1111',
    },
];

/**
 * Cria uma política de Presencia padrão para um tenant
 */
async function createPresenciaPolicy(
    tenantId: string,
    businessContext: string,
    escalationAdminPhone: string,
) {
    console.log(`📝 Criando política de Presencia para tenant ${tenantId}...`);

    const policy = await prisma.tenantPresenciaPolicy.upsert({
        where: { tenantId },
        update: {
            businessContext,
            escalationAdminPhone,
        },
        create: {
            tenantId,
            businessContext,
            escalationAdminPhone,
            // Política operacional padrão
            operational: {
                create: {
                    maxAdvanceBookingDays: 90,
                    minAdvanceBookingDays: 1,
                    allowReschedule: true,
                    maxReschedules: 3,
                    rescheduleDeadlineHours: 24,
                    allowCancellation: true,
                    cancellationDeadlineHours: 24,
                },
            },
            // Política de conteúdo padrão
            content: {
                create: {
                    canTalkAboutPricing: true,
                    canTalkAboutPromo: true,
                    canTalkAboutAvailability: true,
                    forbiddenTopics: [],
                },
            },
            // Política de escalação padrão
            escalation: {
                create: {
                    escalateOnLegalThreat: true,
                    abusiveLanguageThreshold: 3,
                    offTopicThreshold: 3,
                    toolErrorThreshold: 4,
                    frustratedHighThreshold: 2,
                },
            },
        },
        include: {
            operational: true,
            content: true,
            escalation: true,
        },
    });

    console.log(`✅ Política criada: ${policy.id}`);
    return policy;
}

/**
 * Função principal de seed
 *
 * Itera sobre cada tenant e cria suas políticas padrão.
 */
async function main() {
    console.log('🌱 Iniciando seed de Presencia Policies...\n');

    try {
        for (const tenant of SEED_TENANTS) {
            await createPresenciaPolicy(
                tenant.id,
                tenant.businessContext,
                tenant.escalationAdminPhone,
            );
        }

        console.log('\n✨ Seed de Presencia Policies completado com sucesso!');
    } catch (error) {
        console.error('❌ Erro ao fazer seed:', error);
        process.exit(1);
    } finally {
        await prisma.$disconnect();
    }
}

// Executar se for chamado direto
if (require.main === module) {
    main();
}

export { createPresenciaPolicy };
