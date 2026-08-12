import { splitIntoMessageParts, splitIntoResponseBubbles } from './message-splitter.util';

describe('splitIntoMessageParts', () => {
    // ── Estratégia 1: marcador ---MSG_BREAK--- ──

    it('returns single trimmed part when there is no marker', () => {
        const parts = splitIntoMessageParts('  Olá, tudo bem?  ');
        expect(parts).toEqual(['Olá, tudo bem?']);
    });

    it('splits on marker into multiple parts', () => {
        const raw =
            'Oi, tudo bem?\n---MSG_BREAK---\nEncontrei horários na quinta às 15h.\n---MSG_BREAK---\nQual prefere?';
        const parts = splitIntoMessageParts(raw);
        expect(parts).toEqual([
            'Oi, tudo bem?',
            'Encontrei horários na quinta às 15h.',
            'Qual prefere?',
        ]);
    });

    it('respects maxParts limit', () => {
        const raw = 'p1---MSG_BREAK---p2---MSG_BREAK---p3---MSG_BREAK---p4';
        const parts = splitIntoMessageParts(raw, 2);
        expect(parts).toEqual(['p1', 'p2']);
    });

    it('returns empty array for empty/whitespace-only input', () => {
        expect(splitIntoMessageParts('   ')).toEqual([]);
        expect(splitIntoMessageParts('')).toEqual([]);
        expect(splitIntoMessageParts(undefined)).toEqual([]);
    });

    it('filters out empty parts created by consecutive markers', () => {
        const raw = 'p1---MSG_BREAK------MSG_BREAK---p2';
        const parts = splitIntoMessageParts(raw);
        expect(parts).toEqual(['p1', 'p2']);
    });

    // ── Estratégia 2: fallback por \n\n ──

    it('splits on double newline when no marker is present', () => {
        const raw =
            'Oi, Maria! Tudo bem?\n\nEncontrei 3 horários para quinta: 9h, 14h e 16h.\n\nQual horário você prefere?';
        const parts = splitIntoMessageParts(raw);
        expect(parts).toEqual([
            'Oi, Maria! Tudo bem?',
            'Encontrei 3 horários para quinta: 9h, 14h e 16h.',
            'Qual horário você prefere?',
        ]);
    });

    it('prioritizes MSG_BREAK over double newline', () => {
        const raw = 'Parte A\n\nParte B---MSG_BREAK---Parte C\n\nParte D';
        const parts = splitIntoMessageParts(raw);
        // MSG_BREAK splits first, \n\n is preserved inside each part
        expect(parts).toEqual(['Parte A\n\nParte B', 'Parte C\n\nParte D']);
    });

    it('does not split on double newline if parts are too short', () => {
        const raw = 'Oi!\n\nTchau!';
        const parts = splitIntoMessageParts(raw);
        // Both parts < 15 chars, so no paragraph split → returns as single message
        expect(parts).toEqual(['Oi!\n\nTchau!']);
    });

    it('filters short parts but keeps valid ones in paragraph split', () => {
        const raw =
            'Ok\n\nEncontrei os seguintes horários disponíveis para você.\n\nQual horário fica melhor?';
        const parts = splitIntoMessageParts(raw);
        // "Ok" (2 chars) is filtered, the other two are long enough
        expect(parts).toEqual([
            'Encontrei os seguintes horários disponíveis para você.',
            'Qual horário fica melhor?',
        ]);
    });

    it('respects maxParts in paragraph split', () => {
        const raw =
            'Primeira mensagem longa o bastante.\n\nSegunda mensagem longa o bastante.\n\nTerceira mensagem longa.\n\nQuarta mensagem longa.';
        const parts = splitIntoMessageParts(raw, 2);
        expect(parts).toEqual([
            'Primeira mensagem longa o bastante.',
            'Segunda mensagem longa o bastante.',
        ]);
    });

    it('returns single message when only one paragraph after filtering', () => {
        const raw = 'Oi\n\nEssa é uma mensagem longa com conteúdo relevante para o cliente.';
        const parts = splitIntoMessageParts(raw);
        // "Oi" is too short → only 1 valid part → single message
        expect(parts).toEqual(['Essa é uma mensagem longa com conteúdo relevante para o cliente.']);
    });

    it('handles triple+ newlines as paragraph separator', () => {
        const raw = 'Primeira parte da mensagem.\n\n\n\nSegunda parte da mensagem.';
        const parts = splitIntoMessageParts(raw);
        expect(parts).toEqual(['Primeira parte da mensagem.', 'Segunda parte da mensagem.']);
    });

    // ── Deduplicação de partes consecutivas idênticas ──

    it('deduplicates consecutive identical parts split by MSG_BREAK', () => {
        const raw =
            'Entendo sua frustração. Vou chamar meu supervisor para ajudá-lo melhor.---MSG_BREAK---Entendo sua frustração. Vou chamar meu supervisor para ajudá-lo melhor.';
        const parts = splitIntoMessageParts(raw);
        expect(parts).toEqual([
            'Entendo sua frustração. Vou chamar meu supervisor para ajudá-lo melhor.',
        ]);
    });

    it('deduplicates consecutive parts ignoring case differences', () => {
        const raw =
            'Oi tudo bem?---MSG_BREAK---oi TUDO bem?---MSG_BREAK---Terceira mensagem diferente.';
        const parts = splitIntoMessageParts(raw);
        expect(parts).toEqual(['Oi tudo bem?', 'Terceira mensagem diferente.']);
    });

    it('does not deduplicate non-consecutive identical parts', () => {
        const raw = 'Repita---MSG_BREAK---Meio---MSG_BREAK---Repita';
        const parts = splitIntoMessageParts(raw);
        expect(parts).toEqual(['Repita', 'Meio', 'Repita']);
    });

    it('deduplicates consecutive identical paragraphs split by double newline', () => {
        const raw =
            'Essa é uma frase longa o bastante pra não ser filtrada.\n\nEssa é uma frase longa o bastante pra não ser filtrada.';
        const parts = splitIntoMessageParts(raw);
        expect(parts).toEqual(['Essa é uma frase longa o bastante pra não ser filtrada.']);
    });

    // ── splitIntoResponseBubbles: sem marcador REPLY (comportamento idêntico ao splitIntoMessageParts) ──

    it('splitIntoResponseBubbles returns single bubble without replyToExternalId when there is no REPLY marker', () => {
        const bubbles = splitIntoResponseBubbles('Olá, tudo bem?');
        expect(bubbles).toEqual([{ content: 'Olá, tudo bem?' }]);
    });

    it('splitIntoResponseBubbles falls back to MSG_BREAK splitting without REPLY marker', () => {
        const bubbles = splitIntoResponseBubbles('Parte 1---MSG_BREAK---Parte 2');
        expect(bubbles).toEqual([{ content: 'Parte 1' }, { content: 'Parte 2' }]);
    });

    it('splitIntoResponseBubbles returns empty array for empty input', () => {
        expect(splitIntoResponseBubbles('')).toEqual([]);
        expect(splitIntoResponseBubbles(null)).toEqual([]);
        expect(splitIntoResponseBubbles(undefined)).toEqual([]);
    });

    // ── splitIntoResponseBubbles: com marcador REPLY ──

    it('splitIntoResponseBubbles parses a single REPLY block', () => {
        const raw = '---REPLY:wamid.AAA---\nSim, fazemos manicure!';
        const bubbles = splitIntoResponseBubbles(raw);
        expect(bubbles).toEqual([
            { content: 'Sim, fazemos manicure!', replyToExternalId: 'wamid.AAA' },
        ]);
    });

    it('splitIntoResponseBubbles parses multiple REPLY blocks, each with its own wamid', () => {
        const raw =
            '---REPLY:wamid.AAA---\nSim, fazemos manicure!\n---REPLY:wamid.BBB---\nAos domingos ficamos fechados.';
        const bubbles = splitIntoResponseBubbles(raw);
        expect(bubbles).toEqual([
            { content: 'Sim, fazemos manicure!', replyToExternalId: 'wamid.AAA' },
            { content: 'Aos domingos ficamos fechados.', replyToExternalId: 'wamid.BBB' },
        ]);
    });

    it('splitIntoResponseBubbles sub-splits a long REPLY block by MSG_BREAK, carrying the same replyToExternalId', () => {
        const raw = '---REPLY:wamid.AAA---\nParte 1---MSG_BREAK---Parte 2';
        const bubbles = splitIntoResponseBubbles(raw);
        expect(bubbles).toEqual([
            { content: 'Parte 1', replyToExternalId: 'wamid.AAA' },
            { content: 'Parte 2', replyToExternalId: 'wamid.AAA' },
        ]);
    });

    it('splitIntoResponseBubbles respects maxParts across all REPLY blocks combined', () => {
        const raw =
            '---REPLY:wamid.AAA---\nUm\n---REPLY:wamid.BBB---\nDois\n---REPLY:wamid.CCC---\nTrês\n---REPLY:wamid.DDD---\nQuatro';
        const bubbles = splitIntoResponseBubbles(raw, 3);
        expect(bubbles).toHaveLength(3);
    });

    it('splitIntoResponseBubbles does not truncate multi-paragraph bubbles within a small number of blocks (Round 5 fix)', () => {
        // Rajada de 2 perguntas: a 1a resposta (citada) tem 2 parágrafos, a 2a
        // (NO_REPLY) também tem 2 parágrafos — 4 bolhas no total, mas só 2
        // blocos distintos (dentro do maxParts default de 3). Nenhuma bolha
        // deveria ser perdida: o corte global antigo (bubbles.length > maxParts)
        // cortaria a 4a bolha silenciosamente.
        const raw =
            '---REPLY:wamid.AAA---\n' +
            'Primeiro parágrafo da resposta citada, longo o bastante.\n\n' +
            'Segundo parágrafo da resposta citada, também longo o bastante.\n' +
            '---NO_REPLY---\n' +
            'Primeiro parágrafo da resposta livre, longo o bastante.\n\n' +
            'Segundo parágrafo da resposta livre, também longo o bastante.';
        const bubbles = splitIntoResponseBubbles(raw);
        expect(bubbles).toEqual([
            {
                content: 'Primeiro parágrafo da resposta citada, longo o bastante.',
                replyToExternalId: 'wamid.AAA',
            },
            {
                content: 'Segundo parágrafo da resposta citada, também longo o bastante.',
                replyToExternalId: 'wamid.AAA',
            },
            { content: 'Primeiro parágrafo da resposta livre, longo o bastante.' },
            { content: 'Segundo parágrafo da resposta livre, também longo o bastante.' },
        ]);
    });

    it('splitIntoResponseBubbles ignores empty REPLY blocks', () => {
        const raw = '---REPLY:wamid.AAA---\n\n---REPLY:wamid.BBB---\nSó essa tem texto.';
        const bubbles = splitIntoResponseBubbles(raw);
        expect(bubbles).toEqual([
            { content: 'Só essa tem texto.', replyToExternalId: 'wamid.BBB' },
        ]);
    });

    // ── splitIntoResponseBubbles: com marcador ---NO_REPLY--- ──

    it('splitIntoResponseBubbles splits a REPLY block followed by a NO_REPLY block into 2 bubbles', () => {
        const raw = '---REPLY:wamid.AAA---\ntexto citado\n---NO_REPLY---\ntexto sem citação';
        const bubbles = splitIntoResponseBubbles(raw);
        expect(bubbles).toEqual([
            { content: 'texto citado', replyToExternalId: 'wamid.AAA' },
            { content: 'texto sem citação' },
        ]);
        expect(bubbles[1]).not.toHaveProperty('replyToExternalId');
    });

    it('splitIntoResponseBubbles returns a single bubble without replyToExternalId for NO_REPLY-only input', () => {
        const raw = '---NO_REPLY---\ntexto';
        const bubbles = splitIntoResponseBubbles(raw);
        expect(bubbles).toEqual([{ content: 'texto' }]);
        expect(bubbles[0]).not.toHaveProperty('replyToExternalId');
    });

    it('splitIntoResponseBubbles supports multiple REPLY blocks followed by a NO_REPLY block', () => {
        const raw =
            '---REPLY:wamid.AAA---\nSim, fazemos manicure!\n---REPLY:wamid.BBB---\nAos domingos ficamos fechados.\n---NO_REPLY---\nMais alguma coisa?';
        const bubbles = splitIntoResponseBubbles(raw);
        expect(bubbles).toEqual([
            { content: 'Sim, fazemos manicure!', replyToExternalId: 'wamid.AAA' },
            { content: 'Aos domingos ficamos fechados.', replyToExternalId: 'wamid.BBB' },
            { content: 'Mais alguma coisa?' },
        ]);
    });

    it('splitIntoResponseBubbles ignores an empty NO_REPLY block', () => {
        const raw = '---REPLY:wamid.AAA---\nSó essa tem texto.\n---NO_REPLY---\n';
        const bubbles = splitIntoResponseBubbles(raw);
        expect(bubbles).toEqual([
            { content: 'Só essa tem texto.', replyToExternalId: 'wamid.AAA' },
        ]);
    });
});
