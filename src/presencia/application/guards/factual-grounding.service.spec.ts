import { FactualGroundingService } from './factual-grounding.service';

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

        it('retorna array vazio para string vazia', () => {
            expect(service.extractClaims('')).toHaveLength(0);
        });

        it('extrai ISO datetime', () => {
            const claims = service.extractClaims(
                'Sua consulta está marcada para 2026-04-16T14:00.',
            );
            expect(claims.some(c => c.includes('2026-04-16'))).toBe(true);
        });

        it('extrai prazo em dias úteis ("3 a 5 dias úteis")', () => {
            const claims = service.extractClaims(
                'Normalmente a gente entrega em 3 a 5 dias úteis, dependendo da demanda.',
            );
            expect(claims.some(c => c.includes('dias'))).toBe(true);
        });

        it('extrai prazo em horas ("48 horas")', () => {
            const claims = service.extractClaims('O prazo de entrega é de 48 horas.');
            expect(claims.some(c => c.includes('horas'))).toBe(true);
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

        it('retorna grounded=true para preço redondo escrito com centavos ("r$ 40,00" vs price:40)', () => {
            // Forma natural em pt-BR de citar um preço inteiro — o tool result
            // serializa o número sem casas decimais (JSON.stringify(40) === "40").
            const claims = ['r$ 40,00'];
            const toolResults = [
                '{"name":"Lavagem de Edredom Casal","price":40,"durationMinutes":60}',
            ];

            const result = service.groundResponse(claims, toolResults);
            expect(result.grounded).toBe(true);
        });

        it('retorna grounded=true para preço com separador de milhar ("r$ 1.200,00" vs price:1200)', () => {
            const claims = ['r$ 1.200,00'];
            const toolResults = ['{"name":"Pacote Anual","price":1200}'];

            const result = service.groundResponse(claims, toolResults);
            expect(result.grounded).toBe(true);
        });

        it('retorna grounded=false quando a IA inventa um prazo sem ter chamado nenhuma tool no turno', () => {
            // Reprodução do incidente real: a IA respondeu "3 a 5 dias úteis" pra
            // um serviço com durationMinutes=2880 (48h) sem chamar list_services —
            // o turno não teve tool result nenhum, então a claim tem que ser
            // barrada mesmo sem checar o valor específico.
            const claims = service.extractClaims(
                'Normalmente a gente entrega em 3 a 5 dias úteis, dependendo da demanda.',
            );
            const result = service.groundResponse(claims, []);
            expect(result.grounded).toBe(false);
        });

        it('retorna grounded=true para prazo em dias convertido corretamente pra durationMinutes ("2 dias" vs durationMinutes:2880)', () => {
            const claims = ['2 dias'];
            const toolResults = ['{"name":"Lavagem de Edredom Casal","durationMinutes":2880}'];

            const result = service.groundResponse(claims, toolResults);
            expect(result.grounded).toBe(true);
        });

        it('retorna grounded=true para prazo em horas convertido corretamente pra durationMinutes ("48 horas" vs durationMinutes:2880)', () => {
            const claims = ['48 horas'];
            const toolResults = ['{"name":"Lavagem de Edredom Casal","durationMinutes":2880}'];

            const result = service.groundResponse(claims, toolResults);
            expect(result.grounded).toBe(true);
        });

        it('retorna grounded=true quando um dos lados do intervalo bate com durationMinutes ("3 a 5 dias" vs durationMinutes:4320)', () => {
            const claims = ['3 a 5 dias'];
            const toolResults = ['{"name":"Serviço X","durationMinutes":4320}']; // 3 dias

            const result = service.groundResponse(claims, toolResults);
            expect(result.grounded).toBe(true);
        });

        it('retorna grounded=false para prazo que não bate com nenhum durationMinutes do turno', () => {
            const claims = ['10 dias'];
            const toolResults = ['{"name":"Lavagem de Edredom Casal","durationMinutes":2880}']; // 2 dias

            const result = service.groundResponse(claims, toolResults);
            expect(result.grounded).toBe(false);
        });

        it('retorna grounded=true quando a claim já apareceu numa resposta anterior da própria IA (sem tool neste turno)', () => {
            // Cenário real: a IA listou os preços numa mensagem, o cliente escolheu
            // um tamanho na mensagem seguinte, e a IA só confirma o preço que já
            // tinha mostrado — sem chamar list_services de novo. O chamador
            // (PresenciaService) passa o texto de respostas anteriores da IA como
            // parte de `toolResults`; aqui simulamos exatamente esse texto.
            const claims = ['r$ 50'];
            const previousAssistantReply =
                'Perfeito! A gente oferece lavagem de edredom em vários tamanhos: Edredom Solteiro: R$ 30, Edredom Casal: R$ 40, Edredom Queen: R$ 50';

            const result = service.groundResponse(claims, [previousAssistantReply]);
            expect(result.grounded).toBe(true);
        });
    });

    describe('extractActionClaims', () => {
        it('extrai verbo de ação formal ("confirmado")', () => {
            const claims = service.extractActionClaims('Agendamento confirmado para amanhã.');
            expect(claims).toContain('confirmado');
        });

        it('extrai verbo de ação informal em 1ª pessoa ("agendei")', () => {
            const claims = service.extractActionClaims(
                'Perfeito! Agendei pra amanhã, segunda-feira, às 9h.',
            );
            expect(claims).toContain('agendei');
        });

        it('extrai "cancelei" e "remarquei"', () => {
            expect(service.extractActionClaims('Cancelei seu agendamento.')).toContain('cancelei');
            expect(service.extractActionClaims('Já remarquei pra sexta.')).toContain('remarquei');
        });

        it('retorna array vazio quando não há afirmação de ação concluída', () => {
            expect(
                service.extractActionClaims('Tenho 9h, 14h ou 16h amanhã, qual prefere?'),
            ).toHaveLength(0);
        });
    });

    describe('groundActionClaims', () => {
        it('retorna grounded=true quando não há claims de ação', () => {
            const result = service.groundActionClaims([], false);
            expect(result.grounded).toBe(true);
        });

        it('retorna grounded=true quando a tool de ação rodou com sucesso no turno', () => {
            const result = service.groundActionClaims(['agendei'], true);
            expect(result.grounded).toBe(true);
        });

        it('retorna grounded=false quando afirma ação concluída sem a tool ter rodado — reprodução do incidente real', () => {
            // Cliente: "Perfeito, pode ser as 9". IA respondeu "Perfeito! Agendei pra
            // amanhã, segunda-feira, às 9h..." mas os logs mostram
            // "AI returned final response (no tool calls needed)" nesse turno —
            // create_appointment nunca rodou. O agendamento nunca apareceu no painel
            // porque, de fato, nunca foi criado; a IA só afirmou que tinha sido.
            const claims = service.extractActionClaims(
                'Perfeito! Agendei pra amanhã, segunda-feira, às 9h para buscar seu edredom Queen.',
            );
            const result = service.groundActionClaims(claims, false);
            expect(result.grounded).toBe(false);
            expect(result.ungroundedClaims).toContain('agendei');
        });

        it('não aceita respaldo de resposta anterior da IA — só tool bem-sucedida NESTE turno', () => {
            // Diferente de groundResponse (preço/prazo), aqui repetir algo que a IA já
            // disse antes não prova que a ação foi executada agora — por isso
            // groundActionClaims nem recebe texto de turnos anteriores como parâmetro,
            // só o booleano "a tool rodou com sucesso neste turno".
            const claims = service.extractActionClaims('Agendei às 9h.');
            const result = service.groundActionClaims(claims, false);
            expect(result.grounded).toBe(false);
        });
    });
});

describe('FactualGroundingService.groundResponse com referência do tenant', () => {
    const svc = new FactualGroundingService();
    const reference = [
        '# CONTEXTO DE NEGÓCIO\n\nLavagem simples: R$ 50,00. Funcionamos das 9h às 18h. Cancelamento até 24h antes.',
    ];

    it('preço presente na referência passa mesmo sem tool no turno', () => {
        expect(svc.groundResponse(['r$ 50,00'], [], reference)).toEqual({
            grounded: true,
            ungroundedClaims: [],
        });
    });

    it('horário que só existe na referência não passa', () => {
        expect(svc.groundResponse(['9h'], [], reference)).toEqual({
            grounded: false,
            ungroundedClaims: ['9h'],
        });
    });

    it('horário contido num prazo da referência não passa ("4h" dentro de "24h")', () => {
        expect(svc.groundResponse(['4h'], ['{"ok":true}'], reference).grounded).toBe(false);
    });

    it('sem referência, comportamento anterior', () => {
        expect(svc.groundResponse(['r$ 50,00'], []).grounded).toBe(false);
        expect(svc.groundResponse(['9h'], ['{"slots":["09:00"]}']).grounded).toBe(true);
    });
});
