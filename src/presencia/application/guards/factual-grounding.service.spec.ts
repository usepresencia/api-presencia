import { FactualGroundingService } from './factual-grounding.service';
import { UNGROUNDED_FALLBACK_MESSAGE } from '@/presencia/config/guard-messages';

describe('FactualGroundingService', () => {
    const service = new FactualGroundingService();

    describe('extractClaims', () => {
        it('retorna array vazio para resposta genérica', () => {
            const claims = service.extractClaims(
                'Posso ajudar com agendamento, remarcação ou cancelamento.',
            );
            expect(claims).toHaveLength(0);
        });

        it('extrai horário no formato "14h"', () => {
            const claims = service.extractClaims('Seu agendamento é amanhã às 14h.');
            expect(claims.some(c => c.includes('14h'))).toBe(true);
        });

        it('extrai horário no formato "14:30"', () => {
            const claims = service.extractClaims('Horário disponível: 14:30.');
            expect(claims.some(c => c.includes('14:30'))).toBe(true);
        });

        it('extrai preço em reais', () => {
            const claims = service.extractClaims('O serviço custa R$ 150,00.');
            expect(claims.some(c => c.includes('r$') || c.includes('150'))).toBe(true);
        });

        it('extrai status de agendamento', () => {
            const claims = service.extractClaims('Agendamento confirmado para amanhã.');
            expect(claims.length).toBeGreaterThan(0);
        });

        it('retorna array vazio para string vazia', () => {
            expect(service.extractClaims('')).toHaveLength(0);
        });

        it('extrai ISO datetime', () => {
            const claims = service.extractClaims(
                'Sua consulta está marcada para 2026-04-16T14:00.',
            );
            expect(claims.some(c => c.includes('2026-04-16'))).toBe(true);
        });
    });

    describe('groundResponse', () => {
        it('retorna grounded=true quando não há claims', () => {
            const result = service.groundResponse([], []);
            expect(result.grounded).toBe(true);
            expect(result.ungroundedClaims).toHaveLength(0);
        });

        it('retorna grounded=false quando há claims e nenhum tool result', () => {
            const claims = service.extractClaims('Seu agendamento está confirmado para as 14h.');
            expect(claims.length).toBeGreaterThan(0);

            const result = service.groundResponse(claims, []);
            expect(result.grounded).toBe(false);
            expect(result.ungroundedClaims.length).toBeGreaterThan(0);
        });

        it('retorna grounded=true quando claim está nos tool results', () => {
            const claims = ['14h'];
            const toolResults = ['{"dateTime":"2026-04-16T14:00:00","status":"confirmed"}'];

            const result = service.groundResponse(claims, toolResults);
            expect(result.grounded).toBe(true);
        });

        it('retorna grounded=false quando claim não está nos tool results', () => {
            const claims = ['15h30'];
            const toolResults = ['{"dateTime":"2026-04-16T14:00:00","status":"confirmed"}'];

            const result = service.groundResponse(claims, toolResults);
            expect(result.grounded).toBe(false);
            expect(result.ungroundedClaims).toContain('15h30');
        });

        it('retorna grounded=true para resposta genérica sem claims e sem tools', () => {
            const claims = service.extractClaims('Oi! Como posso ajudar você hoje?');
            const result = service.groundResponse(claims, []);
            expect(result.grounded).toBe(true);
        });

        it('retorna grounded=false e lista claims não encontradas', () => {
            // LLM inventou o nome "Dr. Roberto" — não está nos tool results
            const claims = service.extractClaims('Sua consulta com Dr. Roberto é às 10h.');
            const toolResults = [
                '{"professionalName":"Dra. Ana","dateTime":"2026-04-16T09:00:00"}',
            ];

            const result = service.groundResponse(claims, toolResults);
            // 10h não está nos tool results (que têm 09:00)
            const hasUngroundedTime = result.ungroundedClaims.some(c => c.includes('10h'));
            expect(hasUngroundedTime || !result.grounded).toBe(true);
        });

        it('verifica grounding com múltiplos tool results', () => {
            const claims = ['r$ 120'];
            const toolResults = [
                '{"slots":["2026-04-16T14:00:00"]}',
                '{"name":"Massagem","price":120}',
            ];

            const result = service.groundResponse(claims, toolResults);
            expect(result.grounded).toBe(true);
        });
    });

    describe('groundResponse — datas relativas', () => {
        // 2026-06-12 é uma sexta-feira
        const now = new Date('2026-06-12T10:00:00');

        it('ancora "amanhã às 14" quando tool result tem o ISO de amanhã com 14h', () => {
            const claims = service.extractClaims('Seu horário é amanhã às 14, confirmado?');
            const result = service.groundResponse(
                claims.filter(c => c.includes('amanhã')),
                ['{"dateTime":"2026-06-13T14:00:00","service":"Corte"}'],
                now,
            );
            expect(result.grounded).toBe(true);
        });

        it('NÃO ancora "amanhã às 14" quando tool result tem outra data', () => {
            const result = service.groundResponse(
                ['amanhã às 14'],
                ['{"dateTime":"2026-06-20T14:00:00"}'],
                now,
            );
            expect(result.grounded).toBe(false);
        });

        it('NÃO ancora "amanhã às 14" quando o horário difere', () => {
            const result = service.groundResponse(
                ['amanhã às 14'],
                ['{"dateTime":"2026-06-13T09:00:00"}'],
                now,
            );
            expect(result.grounded).toBe(false);
        });

        it('ancora dia da semana: "terça às 9" → próxima terça (2026-06-16) às 09h', () => {
            const result = service.groundResponse(
                ['terça às 9'],
                ['{"dateTime":"2026-06-16T09:00:00"}'],
                now,
            );
            expect(result.grounded).toBe(true);
        });

        it('ancora "hoje às 15" com a data de hoje', () => {
            const result = service.groundResponse(
                ['hoje às 15'],
                ['{"dateTime":"2026-06-12T15:30:00"}'],
                now,
            );
            expect(result.grounded).toBe(true);
        });

        it('mantém compatibilidade: claims simples ("14h") seguem funcionando sem now', () => {
            const result = service.groundResponse(['14h'], ['{"dateTime":"2026-06-13T14:00:00"}']);
            expect(result.grounded).toBe(true);
        });

        it('ancora "amanhã às 14" contra tool result UTC real (.toISOString)', () => {
            const result = service.groundResponse(
                ['amanhã às 14'],
                ['{"dateTime":"2026-06-13T17:00:00.000Z"}'],
                now,
            );
            expect(result.grounded).toBe(true);
        });

        it('NÃO ancora quando data e hora vêm de slots diferentes (match posicional)', () => {
            const result = service.groundResponse(
                ['amanhã às 14'],
                ['{"a":"2026-06-13T09:00:00"}', '{"b":"2026-06-20T14:00:00"}'],
                now,
            );
            expect(result.grounded).toBe(false);
        });

        it('NÃO ancora hora inválida (>23)', () => {
            const result = service.groundResponse(
                ['amanhã às 30'],
                ['{"dateTime":"2026-06-13T09:30:00"}'],
                now,
            );
            expect(result.grounded).toBe(false);
        });

        it('resolve "depois de amanhã" com offset +2', () => {
            const result = service.groundResponse(
                ['depois de amanhã às 9'],
                ['{"dateTime":"2026-06-14T09:00:00"}'],
                now,
            );
            expect(result.grounded).toBe(true);
        });

        it('atravessa borda de mês: "amanhã" em 30/06 → 01/07', () => {
            const endOfMonth = new Date('2026-06-30T10:00:00');
            const result = service.groundResponse(
                ['amanhã às 10'],
                ['{"dateTime":"2026-07-01T10:00:00"}'],
                endOfMonth,
            );
            expect(result.grounded).toBe(true);
        });

        it('ancora claim simples "14h" contra serialização UTC (17:00Z)', () => {
            const result = service.groundResponse(
                ['14h'],
                ['{"dateTime":"2026-06-13T17:00:00.000Z"}'],
            );
            expect(result.grounded).toBe(true);
        });
    });

    describe('UNGROUNDED_FALLBACK_MESSAGE', () => {
        it('convida o cliente a reformular (contém "de novo" e termina ou contém "?")', () => {
            const msg = UNGROUNDED_FALLBACK_MESSAGE.toLowerCase();
            expect(msg).toContain('de novo');
            expect(UNGROUNDED_FALLBACK_MESSAGE).toMatch(/\?/);
        });

        it('não promete supervisor nem colega nem chamada (escalação não ocorreu)', () => {
            const msg = UNGROUNDED_FALLBACK_MESSAGE.toLowerCase();
            expect(msg).not.toMatch(/supervisor|colega|chamar/);
        });

        it('não menciona erros de sistema', () => {
            const msg = UNGROUNDED_FALLBACK_MESSAGE.toLowerCase();
            expect(msg).not.toMatch(/sistema|erro/);
        });
    });
});
