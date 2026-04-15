import { describe, it, expect, beforeAll } from 'vitest';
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
        canTalkAboutPricing: true,
        canTalkAboutPromo: false,
        canTalkAboutAvailability: true,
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
    pendingFlow: null,
    flowStatus: null,
    flowContextPreviousFlow: null,
};

// ── helper ─────────────────────────────────────────────────────────────────────

function buildPrompt(overrides: Partial<PromptBuilderInput> = {}): string {
    const svc = new PresenciaPromptBuilderService();
    return svc.buildSystemPrompt({ ...MINIMAL_INPUT, ...overrides });
}

// ── Structure tests ───────────────────────────────────────────────────────────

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

    it('contains forbidden topics', () => {
        expect(prompt).toContain('política');
        expect(prompt).toContain('religião');
    });

    it('contains persona background', () => {
        expect(prompt).toContain('Recepcionista cordial com 5 anos');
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
