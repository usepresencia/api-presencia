import {
    PresenciaEscalationEvent,
    escalationReasonToLabel,
    escalationPriorityToSymbol,
} from './presencia-escalation.event';

describe('PresenciaEscalationEvent', () => {
    const validPayload = {
        reason: 'legal_threat' as const,
        priority: 'critical' as const,
        conversationId: 'conv-123',
        contactName: 'João',
        contactPhone: '+55 11 98765-4321',
        adminPhone: '+55 11 91111-2222',
        context: { message: 'I will sue' },
        detectedAt: new Date(),
    };

    describe('create', () => {
        it('cria evento com payload válido', () => {
            const event = PresenciaEscalationEvent.create(validPayload, {
                tenantId: 'tenant-1',
            });
            expect(event.type).toBe('ESCALATION_TRIGGERED');
            expect(event.tenantId).toBe('tenant-1');
            expect(event.payload.reason).toBe('legal_threat');
        });

        it('lança erro para reason inválido', () => {
            const invalid = { ...validPayload, reason: 'invalid_reason' as any };
            expect(() => {
                PresenciaEscalationEvent.create(invalid, { tenantId: 'tenant-1' });
            }).toThrow();
        });

        it('lança erro para priority inválido', () => {
            const invalid = { ...validPayload, priority: 'invalid_priority' as any };
            expect(() => {
                PresenciaEscalationEvent.create(invalid, { tenantId: 'tenant-1' });
            }).toThrow();
        });

        it('todas as 6 reasons são válidas', () => {
            const reasons = [
                'legal_threat',
                'abusive_language',
                'repeated_off_topic',
                'tool_error_after_retries',
                'frustrated_high',
                'data_not_found',
            ] as const;

            reasons.forEach(reason => {
                const payload = { ...validPayload, reason };
                const event = PresenciaEscalationEvent.create(payload, { tenantId: 'tenant-1' });
                expect(event.type).toBe('ESCALATION_TRIGGERED');
            });
        });

        it('todas as 3 priorities são válidas', () => {
            const priorities = ['critical', 'high', 'normal'] as const;

            priorities.forEach(priority => {
                const payload = { ...validPayload, priority };
                const event = PresenciaEscalationEvent.create(payload, { tenantId: 'tenant-1' });
                expect(event.type).toBe('ESCALATION_TRIGGERED');
            });
        });

        it('propaga context opcionales', () => {
            const event = PresenciaEscalationEvent.create(validPayload, {
                tenantId: 'tenant-1',
                contactId: 'contact-123',
                conversationId: 'conv-123',
            });
            expect(event.contactId).toBe('contact-123');
        });
    });
});

describe('escalationReasonToLabel', () => {
    it('mapeia legal_threat para "Ameaça Legal"', () => {
        expect(escalationReasonToLabel('legal_threat')).toBe('Ameaça Legal');
    });

    it('mapeia frustrated_high para "Cliente Frustrado"', () => {
        expect(escalationReasonToLabel('frustrated_high')).toBe('Cliente Frustrado');
    });

    it('mapeia data_not_found para "Dados Não Encontrados"', () => {
        expect(escalationReasonToLabel('data_not_found')).toBe('Dados Não Encontrados');
    });

    it('todas as 6 reasons têm label', () => {
        const reasons = [
            'legal_threat',
            'abusive_language',
            'repeated_off_topic',
            'tool_error_after_retries',
            'frustrated_high',
            'data_not_found',
        ] as const;

        reasons.forEach(reason => {
            const label = escalationReasonToLabel(reason);
            expect(typeof label).toBe('string');
            expect(label.length).toBeGreaterThan(0);
        });
    });
});

describe('escalationPriorityToSymbol', () => {
    it('mapeia critical para 🔴', () => {
        expect(escalationPriorityToSymbol('critical')).toBe('🔴');
    });

    it('mapeia high para 🟠', () => {
        expect(escalationPriorityToSymbol('high')).toBe('🟠');
    });

    it('mapeia normal para 🟡', () => {
        expect(escalationPriorityToSymbol('normal')).toBe('🟡');
    });

    it('todas as 3 priorities têm symbol', () => {
        const priorities = ['critical', 'high', 'normal'] as const;

        priorities.forEach(priority => {
            const symbol = escalationPriorityToSymbol(priority);
            expect(typeof symbol).toBe('string');
            expect(symbol.length).toBeGreaterThan(0);
        });
    });
});
