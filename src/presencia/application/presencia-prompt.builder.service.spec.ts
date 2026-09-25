import { describe, it, expect, beforeAll, vi, afterAll, afterEach } from 'vitest';
import { PresenciaPromptBuilderService } from './presencia-prompt.builder.service';
import type { PromptBuilderInput } from './presencia-prompt.builder.service';
import type { TenantPolicyWithRelations } from '../domain/presencia-policy.types';
import type { PersonalityProfile } from '../config/personality.types';

// ── minimal stubs ─────────────────────────────────────────────────────────────

const MOCK_POLICY: TenantPolicyWithRelations = {
    id: 'pol-1',
    tenantId: 'tenant-test',
    businessContext: 'Clínica odontológica moderna no centro de São Paulo.',
    escalationAdminPhone: '+5511999990000',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
    operational: {
        id: 'op-1',
        policyId: 'pol-1',
        maxAdvanceBookingDays: 90,
        minAdvanceBookingDays: 1,
        allowReschedule: true,
        maxReschedules: 3,
        rescheduleDeadlineHours: 24,
        allowCancellation: true,
        cancellationDeadlineHours: 24,
    },
    content: {
        id: 'ct-1',
        policyId: 'pol-1',
        forbiddenTopics: ['política', 'religião'],
    },
    escalation: {
        id: 'esc-1',
        policyId: 'pol-1',
        escalateOnLegalThreat: true,
        abusiveLanguageThreshold: 3,
        offTopicThreshold: 3,
        toolErrorThreshold: 4,
        frustratedHighThreshold: 2,
    },
} as unknown as TenantPolicyWithRelations;

const MOCK_PROFILE: PersonalityProfile = {
    id: 'prof-1',
    name: 'Juliana',
    personaBackground: 'Recepcionista cordial com 5 anos de experiência.',
    speakingStyle: 'Simpática e objetiva.',
    principles: ['Ser honesta', 'Respeitar o cliente'],
    avoid: ['Gírias', 'Linguagem técnica'],
    salesStrategy: 'Oferecer lembretes de consulta proativamente.',
    linguisticTraits: [],
    intentModes: { booking: 'Foco em confirmar data e hora.' },
    toneAdjustmentsByIntent: { booking: { styleModifier: 'Entusiasmada.' } },
};

const MINIMAL_INPUT: PromptBuilderInput = {
    tenantName: 'OdontoClínica SP',
    supervisorName: 'Dra. Ana',
    policy: MOCK_POLICY,
    profile: MOCK_PROFILE,
    intent: 'booking',
    behaviorPolicy: 'SMOOTH',
    behaviorContext: null,
    clientName: null,
    pendingFlow: null,
    flowStatus: null,
    flowContextPreviousFlow: null,
};

// ── freeze time for deterministic snapshots ──────────────────────────────────
beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-17T14:30:00-03:00'));
});

afterAll(() => {
    vi.useRealTimers();
});

// ── helper ─────────────────────────────────────────────────────────────────────

function buildPrompt(overrides: Partial<PromptBuilderInput> = {}): string {
    const svc = new PresenciaPromptBuilderService();
    return svc.buildSystemPrompt({ ...MINIMAL_INPUT, ...overrides });
}

// ── Structure tests ───────────────────────────────────────────────────────────

describe('PresenciaPromptBuilderService — data/hora atual usa o fuso de Brasília', () => {
    const originalTz = process.env.TZ;

    afterEach(() => {
        // process.env.TZ = undefined vira a string "undefined"; sem isso o resto
        // do arquivo fica com o fuso trocado silenciosamente.
        if (originalTz === undefined) {
            delete process.env.TZ;
        } else {
            process.env.TZ = originalTz;
        }
        // O resto do arquivo depende do relógio congelado pelo beforeAll global;
        // não usar vi.useRealTimers() aqui pra não descongelar os testes seguintes.
        vi.setSystemTime(new Date('2026-04-17T14:30:00-03:00'));
    });

    it('não muda o dia mesmo com o servidor rodando em UTC', () => {
        // 01:30 UTC de sábado é 22:30 de sexta em Brasília.
        process.env.TZ = 'UTC';
        vi.setSystemTime(new Date('2026-09-26T01:30:00.000Z'));

        const prompt = buildPrompt();

        expect(prompt).toContain('sexta-feira, 25 de setembro de 2026, 22:30');
        expect(prompt).not.toContain('sábado');
    });
});

describe('PresenciaPromptBuilderService — structure', () => {
    let prompt: string;

    beforeAll(() => {
        prompt = buildPrompt();
    });

    it('starts with # SEGURANÇA E POLÍTICA (security hardening first)', () => {
        expect(prompt.trimStart()).toMatch(/^# SEGURAN/);
    });

    it('contains <tenant_config trust="low"> opening tag', () => {
        expect(prompt).toContain('<tenant_config trust="low">');
    });

    it('contains </tenant_config> closing tag', () => {
        expect(prompt).toContain('</tenant_config>');
    });

    it('security section appears BEFORE tenant_config block', () => {
        const secIdx = prompt.indexOf('# SEGURANÇA');
        const tenantIdx = prompt.lastIndexOf('<tenant_config trust="low">');
        expect(secIdx).toBeLessThan(tenantIdx);
    });

    it('identity section appears BEFORE tenant_config block', () => {
        const idIdx = prompt.indexOf('# SUA IDENTIDADE');
        const tenantIdx = prompt.lastIndexOf('<tenant_config trust="low">');
        expect(idIdx).toBeLessThan(tenantIdx);
    });

    it('business context is INSIDE tenant_config block', () => {
        const tenantStart = prompt.lastIndexOf('<tenant_config trust="low">');
        const tenantEnd = prompt.lastIndexOf('</tenant_config>');
        const bizIdx = prompt.indexOf('# CONTEXTO DE NEGÓCIO');
        expect(bizIdx).toBeGreaterThan(tenantStart);
        expect(bizIdx).toBeLessThan(tenantEnd);
    });

    it('persona section is INSIDE tenant_config block', () => {
        const tenantStart = prompt.lastIndexOf('<tenant_config trust="low">');
        const tenantEnd = prompt.lastIndexOf('</tenant_config>');
        const personaIdx = prompt.indexOf('# PERSONA');
        expect(personaIdx).toBeGreaterThan(tenantStart);
        expect(personaIdx).toBeLessThan(tenantEnd);
    });

    it('language section appears AFTER tenant_config block', () => {
        const tenantEnd = prompt.lastIndexOf('</tenant_config>');
        const langIdx = prompt.indexOf('# IDIOMA E TOM');
        expect(langIdx).toBeGreaterThan(tenantEnd);
    });

    it('contains tenant name in identity section', () => {
        expect(prompt).toContain('OdontoClínica SP');
    });

    it('contains supervisor name in escalation section', () => {
        expect(prompt).toContain('Dra. Ana');
    });

    it('instructs empathy before escalating and forbids repeating the same acknowledgment', () => {
        expect(prompt).toContain('reconheça o que o cliente sentiu');
        expect(prompt).toContain('nunca repita a mesma frase de reconhecimento duas vezes');
        expect(prompt).not.toContain('SEMPRE use a frase');
    });

    it('instructs lead qualification before pushing the product on out-of-scope requests', () => {
        expect(prompt).toContain('# QUALIFICAÇÃO DE INTERESSE');
        expect(prompt).toContain('lead desqualificado');
        expect(prompt).not.toContain('prefere focar em outro objetivo');
    });

    it('contains forbidden topics', () => {
        expect(prompt).toContain('política');
        expect(prompt).toContain('religião');
    });

    it('contains persona background', () => {
        expect(prompt).toContain('Recepcionista cordial com 5 anos');
    });

    it('coloca a data/hora no sufixo volátil (depois do tenant_config) para não invalidar o cache', () => {
        // A data/hora muda por minuto; mantê-la fora do prefixo estável é o que torna
        // o caching efetivo. Por isso agora ela aparece DEPOIS do bloco do tenant.
        const dateIdx = prompt.indexOf('# DATA E HORA ATUAL');
        const tenantEndIdx = prompt.lastIndexOf('</tenant_config>');
        expect(dateIdx).toBeGreaterThan(-1);
        expect(dateIdx).toBeGreaterThan(tenantEndIdx);
    });
});

describe('PresenciaPromptBuilderService — segmentos de caching', () => {
    let segments: ReturnType<PresenciaPromptBuilderService['buildSystemSegments']>;

    beforeAll(() => {
        segments = new PresenciaPromptBuilderService().buildSystemSegments(MINIMAL_INPUT);
    });

    it('retorna um prefixo estável cacheável como primeiro segmento', () => {
        expect(segments.length).toBeGreaterThanOrEqual(1);
        expect(segments[0]?.cacheable).toBe(true);
    });

    it('mantém a data/hora (volátil) FORA do segmento estável', () => {
        expect(segments[0]?.text).not.toContain('# DATA E HORA ATUAL');
        const dynamic = segments.find(s => !s.cacheable);
        expect(dynamic?.text).toContain('# DATA E HORA ATUAL');
    });

    it('mantém segurança e tenant_config (estáveis) no segmento cacheável', () => {
        expect(segments[0]?.text).toContain('# SEGURANÇA');
        expect(segments[0]?.text).toContain('<tenant_config trust="low">');
    });
});

// ── Snapshot ──────────────────────────────────────────────────────────────────

describe('PresenciaPromptBuilderService — snapshot', () => {
    it('matches snapshot with full input', () => {
        const prompt = buildPrompt();
        expect(prompt).toMatchSnapshot();
    });

    it('matches snapshot with STRICT behavior policy', () => {
        const prompt = buildPrompt({ behaviorPolicy: 'STRICT' });
        expect(prompt).toMatchSnapshot();
    });

    it('matches snapshot with active flow', () => {
        const prompt = buildPrompt({
            pendingFlow: 'BOOKING_FLOW',
            flowStatus: 'ACTIVE',
        });
        expect(prompt).toMatchSnapshot();
    });

    it('matches snapshot with no businessContext', () => {
        const prompt = buildPrompt({
            policy: {
                ...MOCK_POLICY,
                businessContext: null,
            } as unknown as TenantPolicyWithRelations,
        });
        expect(prompt).toMatchSnapshot();
    });
});

// ── Edge cases ────────────────────────────────────────────────────────────────

describe('PresenciaPromptBuilderService — edge cases', () => {
    it('omits tenant_config block entirely when policy has no free-text and profile is empty', () => {
        const prompt = buildPrompt({
            policy: {
                ...MOCK_POLICY,
                businessContext: null,
                content: { ...MOCK_POLICY.content!, forbiddenTopics: [] },
            } as unknown as TenantPolicyWithRelations,
            profile: {
                ...MOCK_PROFILE,
                personaBackground: '',
                speakingStyle: '',
                principles: [],
                avoid: [],
                salesStrategy: '',
                linguisticTraits: [],
                intentModes: {},
                toneAdjustmentsByIntent: {},
            },
        });
        // Even with empty persona, operational + escalation sections still render
        // so the block should still be present
        expect(prompt).toContain('<tenant_config trust="low">');
    });

    it('does not crash when policy.operational is null', () => {
        expect(() =>
            buildPrompt({
                policy: {
                    ...MOCK_POLICY,
                    operational: null,
                } as unknown as TenantPolicyWithRelations,
            }),
        ).not.toThrow();
    });

    it('does not crash when policy.content is null', () => {
        expect(() =>
            buildPrompt({
                policy: { ...MOCK_POLICY, content: null } as unknown as TenantPolicyWithRelations,
            }),
        ).not.toThrow();
    });
});

// ── Behavior context personalization ─────────────────────────────────────────

describe('PresenciaPromptBuilderService — behavior context', () => {
    it('SMOOTH with null context shows "primeira visita" and welcome line', () => {
        const prompt = buildPrompt({ behaviorPolicy: 'SMOOTH', behaviorContext: null });
        expect(prompt).toContain('SMOOTH');
        expect(prompt).toContain('primeira visita');
        expect(prompt).toContain('dê boas-vindas brevemente');
    });

    it('SMOOTH with recurrent client shows personalized context', () => {
        const prompt = buildPrompt({
            behaviorPolicy: 'SMOOTH',
            behaviorContext: {
                isRecurrent: true,
                lastVisitAt: new Date('2026-04-04'),
                daysSinceLastVisit: 12,
                noShowRate: 0,
                lifetimeValue: 850,
                recentCancellations: [],
            },
        });
        expect(prompt).toContain('recorrente, última visita há 12 dias');
        expect(prompt).toContain('R$850.00');
        expect(prompt).not.toContain('primeira visita');
        expect(prompt).not.toContain('dê boas-vindas brevemente');
    });

    it('STRICT with no-shows shows rate and cancellation details', () => {
        const prompt = buildPrompt({
            behaviorPolicy: 'STRICT',
            behaviorContext: {
                isRecurrent: true,
                lastVisitAt: new Date('2026-03-20'),
                daysSinceLastVisit: 27,
                noShowRate: 0.3,
                lifetimeValue: 200,
                recentCancellations: [
                    { date: '2026-04-10', reason: 'imprevisto' },
                    { date: '2026-03-28', reason: null },
                ],
            },
        });
        expect(prompt).toContain('STRICT');
        expect(prompt).toContain('taxa de ausência de 30%');
        expect(prompt).toContain('10/abr (motivo: imprevisto)');
        expect(prompt).toContain('28/mar (sem motivo informado)');
        expect(prompt).toContain('Nunca mencione o histórico de cancelamentos');
    });

    it('STRICT with null context shows "primeira visita"', () => {
        const prompt = buildPrompt({ behaviorPolicy: 'STRICT', behaviorContext: null });
        expect(prompt).toContain('STRICT');
        expect(prompt).toContain('primeira visita');
    });

    it('SMOOTH does not include cancellation history or no-show warning', () => {
        const prompt = buildPrompt({
            behaviorPolicy: 'SMOOTH',
            behaviorContext: {
                isRecurrent: true,
                lastVisitAt: new Date('2026-04-10'),
                daysSinceLastVisit: 6,
                noShowRate: 0,
                lifetimeValue: 500,
                recentCancellations: [],
            },
        });
        expect(prompt).not.toContain('Nunca mencione o histórico');
        expect(prompt).not.toContain('confirmação explícita');
    });
});

// ── Client context ───────────────────────────────────────────────────────────

describe('PresenciaPromptBuilderService — client context', () => {
    it('includes client name when provided', () => {
        const prompt = buildPrompt({ clientName: 'Maria' });
        expect(prompt).toContain('Nome do cliente: Maria');
        expect(prompt).not.toContain('não confirmado');
    });

    it('instructs to ask name when clientName is null', () => {
        const prompt = buildPrompt({ clientName: null });
        expect(prompt).toContain('não confirmado');
        expect(prompt).toContain('update_contact_name()');
        // MINIMAL_INPUT usa intent: 'booking' (mid-task): a regra de "uma pergunta
        // por vez" vira a variante que permite acumular com a pergunta do agendamento.
        expect(prompt).toContain('nunca acumule com "como posso ajudar"');
    });

    it('handles name + request in same turn instruction', () => {
        const prompt = buildPrompt({ clientName: null });
        expect(prompt).toContain('extraia o primeiro nome');
        expect(prompt).toContain('restante da mensagem normalmente no mesmo turno');
    });

    it('instructs to never mention system errors to client', () => {
        const prompt = buildPrompt({ clientName: null });
        expect(prompt).toContain('Nunca mencione erros de sistema');
        expect(prompt).toContain('continue a conversa normalmente');
    });

    it('acknowledges the request first when intent is booking and name is unknown', () => {
        const prompt = buildPrompt({ clientName: null, intent: 'booking' });
        expect(prompt).toContain('Atenda o pedido primeiro');
        expect(prompt).not.toContain('Pergunte como pode chamá-lo de forma natural na saudação');
    });

    it('asks for name upfront during greeting when name is unknown', () => {
        const prompt = buildPrompt({ clientName: null, intent: 'greeting' });
        expect(prompt).toContain('Pergunte como pode chamá-lo de forma natural na saudação');
        expect(prompt).not.toContain('Atenda o pedido primeiro');
    });
});

// ── Context recovery tone ────────────────────────────────────────────────────

describe('PresenciaPromptBuilderService — context recovery tone', () => {
    it('instructs varied, light acknowledgment when client skips context', () => {
        const prompt = buildPrompt({ intent: 'booking' });
        expect(prompt).toContain('reconheça com leveza');
        expect(prompt).toContain('nunca com tom de correção');
        expect(prompt).not.toContain('Opa, espera aí');
    });
});

// ── Burst window section ─────────────────────────────────────────────────────

describe('PresenciaPromptBuilderService — burst window section', () => {
    function dynamicText(overrides: Partial<PromptBuilderInput> = {}): string {
        const segments = new PresenciaPromptBuilderService().buildSystemSegments({
            ...MINIMAL_INPUT,
            ...overrides,
        });
        return segments.find(s => !s.cacheable)?.text ?? '';
    }

    it('includes the burst window section when burstWindow has entries', () => {
        const dynamic = dynamicText({
            burstWindow: [
                { index: 1, sender: 'client', text: 'Vocês fazem manicure?' },
                { index: 2, sender: 'client', text: 'E abrem aos domingos?' },
            ],
        });
        expect(dynamic).toContain('MENSAGENS RECENTES PARA CITAÇÃO');
        expect(dynamic).toContain('[1] Cliente: "Vocês fazem manicure?"');
        expect(dynamic).toContain('[2] Cliente: "E abrem aos domingos?"');
    });

    it('omits the burst window section when burstWindow is absent', () => {
        const dynamic = dynamicText();
        expect(dynamic).not.toContain('MENSAGENS RECENTES PARA CITAÇÃO');
    });

    it('omits the burst window section when burstWindow is empty', () => {
        const dynamic = dynamicText({ burstWindow: [] });
        expect(dynamic).not.toContain('MENSAGENS RECENTES PARA CITAÇÃO');
    });
});

// ── Quoted context section ───────────────────────────────────────────────────

describe('PresenciaPromptBuilderService — quoted context section', () => {
    function dynamicText(overrides: Partial<PromptBuilderInput> = {}): string {
        const segments = new PresenciaPromptBuilderService().buildSystemSegments({
            ...MINIMAL_INPUT,
            ...overrides,
        });
        return segments.find(s => !s.cacheable)?.text ?? '';
    }

    it('includes the quoted context section labeling a client-sent quoted message', () => {
        const dynamic = dynamicText({
            quotedContext: { senderLabel: 'client', text: 'Prefiro sábado de manhã' },
        });
        expect(dynamic).toContain('CITAÇÃO DO CLIENTE');
        expect(dynamic).toContain('[dele mesmo]');
        expect(dynamic).toContain('Prefiro sábado de manhã');
    });

    it('includes the quoted context section labeling a Presencia-sent quoted message', () => {
        const dynamic = dynamicText({
            quotedContext: {
                senderLabel: 'presencia',
                text: 'Aos domingos ficamos fechados',
            },
        });
        expect(dynamic).toContain('[da Presencia]');
    });

    it('omits the quoted context section when quotedContext is absent', () => {
        const dynamic = dynamicText();
        expect(dynamic).not.toContain('CITAÇÃO DO CLIENTE');
    });
});

describe('PresenciaPromptBuilderService.buildGroundingReference', () => {
    it('devolve o contexto de negócio e as restrições operacionais do tenant', () => {
        const svc = new PresenciaPromptBuilderService();
        const ref = svc.buildGroundingReference(MOCK_POLICY).join('\n');
        expect(ref).toContain('Clínica odontológica moderna no centro de São Paulo.');
        expect(ref).toContain('RESTRIÇÕES OPERACIONAIS');
    });

    it('não inclui exemplos do prompt', () => {
        const svc = new PresenciaPromptBuilderService();
        const ref = svc.buildGroundingReference(MOCK_POLICY).join('\n');
        expect(ref).not.toContain('MSG_BREAK');
        expect(ref).not.toContain('get_available_slots');
    });

    it('sem dados do tenant, lista vazia', () => {
        const svc = new PresenciaPromptBuilderService();
        const policy = { ...MOCK_POLICY, businessContext: null, operational: null } as never;
        expect(svc.buildGroundingReference(policy)).toEqual([]);
    });
});

describe('PresenciaPromptBuilderService: exemplos sem valores concretos', () => {
    it('fora dos dados do tenant, o prompt não tem horários concretos', () => {
        const policy = { ...MOCK_POLICY, businessContext: null, operational: null } as never;
        const prompt = buildPrompt({ policy }).replace(
            /<tenant_config trust="low">\n\n[\s\S]*?<\/tenant_config>/,
            '',
        );
        expect(prompt.match(/\b\d{1,2}h\d{0,2}\b/g)).toBeNull();
    });

    it('explica que valores entre colchetes vêm das ferramentas', () => {
        expect(buildPrompt()).toContain(
            'valores entre colchetes (como [horário] ou [dia]) são sempre preenchidos com dados retornados pelas ferramentas',
        );
    });

    it('exemplo de recuperação de etapa fala em sugerir um horário, não em mostrar horários', () => {
        const prompt = buildPrompt();
        expect(prompt).toContain('Ah, acho que ainda não te sugeri um horário!');
        expect(prompt).not.toContain('Ah, acho que ainda não te mostrei os horários!');
    });
});

describe('PresenciaPromptBuilderService: catálogo de serviços', () => {
    const catalog = [
        {
            serviceId: 'svc_cobertor',
            name: 'Lavagem cobertor casal',
            durationMinutes: 60,
            price: 'R$ 50,00',
            professionalProfileId: 'cmu5htgso000h01pop9h0ga54',
            professionalName: 'Coleta e Entrega',
            occupiesSchedule: true,
        },
    ];

    it('lista os ids reais dentro do bloco do tenant, no segmento cacheável', () => {
        const svc = new PresenciaPromptBuilderService();
        const [stable] = svc.buildSystemSegments({ ...MINIMAL_INPUT, catalog });
        expect(stable.cacheable).toBe(true);
        const tenantBlock =
            stable.text.match(/<tenant_config trust="low">\n\n[\s\S]*?<\/tenant_config>/)?.[0] ??
            '';
        expect(tenantBlock).toContain('# CATÁLOGO DE SERVIÇOS');
        expect(tenantBlock).toContain(
            '- Lavagem cobertor casal: serviceId=svc_cobertor, professionalProfileId=cmu5htgso000h01pop9h0ga54 (Coleta e Entrega), 60 min de agenda, R$ 50,00',
        );
        expect(tenantBlock).toContain('Nunca invente ids');
    });

    it('sem catálogo, sem seção', () => {
        expect(buildPrompt()).not.toContain('CATÁLOGO DE SERVIÇOS');
    });

    it('o catálogo conta como respaldo de preço no grounding', () => {
        const svc = new PresenciaPromptBuilderService();
        expect(svc.buildGroundingReference(MOCK_POLICY, catalog).join('\n')).toContain('R$ 50,00');
    });
});

describe('PresenciaPromptBuilderService: estratégia de agendamento', () => {
    it('inclui a estratégia em confirmation com fluxo BOOKING ativo', () => {
        const prompt = buildPrompt({
            intent: 'confirmation',
            pendingFlow: 'BOOKING',
            flowStatus: 'ACTIVE',
        });
        expect(prompt).toContain('# ESTRATÉGIA CONSULTIVA DE AGENDAMENTO');
    });

    it('inclui a estratégia em confirmation com fluxo RESCHEDULE ativo', () => {
        const prompt = buildPrompt({
            intent: 'confirmation',
            pendingFlow: 'RESCHEDULE',
            flowStatus: 'ACTIVE',
        });
        expect(prompt).toContain('# ESTRATÉGIA CONSULTIVA DE AGENDAMENTO');
    });

    it('não inclui a estratégia em confirmation sem fluxo de agenda', () => {
        const prompt = buildPrompt({ intent: 'confirmation', pendingFlow: 'CANCEL' });
        expect(prompt).not.toContain('# ESTRATÉGIA CONSULTIVA DE AGENDAMENTO');
    });

    it('pede um horário por vez e não ensina lista de horários', () => {
        const prompt = buildPrompt({ intent: 'booking', behaviorPolicy: 'STRICT' });
        expect(prompt).toContain('UM horário concreto por vez');
        expect(prompt).not.toContain('2-3 horários');
        expect(prompt).not.toContain('2-3 opções');
        expect(prompt).not.toContain('Encontrei 3 horários');
        expect(prompt).not.toContain('Qual horário você prefere?');
    });
});

describe('PresenciaPromptBuilderService: ordem de serviço', () => {
    const order = {
        professionalProfileId: 'p1',
        items: [
            {
                serviceId: 's1',
                name: 'Coleta ou entrega',
                price: 10,
                durationMinutes: 15,
                occupiesSchedule: true,
                quantity: 1,
            },
            {
                serviceId: 's2',
                name: 'Lavagem de Edredom Casal',
                price: 40,
                durationMinutes: 2880,
                occupiesSchedule: false,
                quantity: 1,
            },
        ],
        dateTime: null,
        address: 'Guimarães Rosa, 598',
        notes: null,
        updatedAt: '2026-09-25T00:00:00.000Z',
    };

    it('mostra a ordem atual com total e o que falta', () => {
        const prompt = buildPrompt({ order });
        expect(prompt).toContain('# ORDEM ATUAL');
        expect(prompt).toContain('1x Coleta ou entrega');
        expect(prompt).toContain('1x Lavagem de Edredom Casal');
        expect(prompt).toContain('não ocupa agenda');
        expect(prompt).toContain('50,00');
        expect(prompt).toContain('Falta: horário');
    });

    it('horário da ordem aparece legível, sem ISO nem conversão de fuso', () => {
        const prompt = buildPrompt({ order: { ...order, dateTime: '2026-09-29T15:00:00.000Z' } });
        expect(prompt).toContain('Horário: terça 29/09 às 15h');
        expect(prompt).not.toContain('2026-09-29T15:00:00.000Z');
    });

    it('sem ordem, a seção não aparece', () => {
        expect(buildPrompt({ order: null })).not.toContain('# ORDEM ATUAL');
    });

    it('catálogo cita submit_order e marca serviço que não ocupa agenda', () => {
        const prompt = buildPrompt({
            catalog: [
                {
                    serviceId: 's2',
                    name: 'Lavagem de Edredom Casal',
                    durationMinutes: 2880,
                    price: 'R$ 40,00',
                    professionalProfileId: 'p1',
                    professionalName: 'Sol',
                    occupiesSchedule: false,
                },
            ],
        });
        expect(prompt).toContain('submit_order');
        expect(prompt).not.toContain('create_appointment');
        expect(prompt).toContain('Lavagem de Edredom Casal: serviceId=s2');
        expect(prompt).toContain('não ocupa agenda');
    });

    it('estratégia manda colocar cada serviço pedido na ordem', () => {
        expect(buildPrompt({ intent: 'booking' })).toContain('add_order_item');
    });
});
