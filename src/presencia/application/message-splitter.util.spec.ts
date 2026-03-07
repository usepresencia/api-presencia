import { splitIntoMessageParts } from './message-splitter.util';

describe('splitIntoMessageParts', () => {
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
});
