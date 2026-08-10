import { describe, it, expect } from 'vitest';
import { testPatterns, IDENTITY_CHALLENGE_PATTERNS_TEST } from './patterns';

describe('IDENTITY_CHALLENGE_PATTERNS_TEST', () => {
    it.each([
        'Você é um robô ou uma pessoa de verdade?',
        'Quero falar com uma pessoa de verdade, não com robô',
        'Isso é um chatbot?',
        'Você é uma inteligência artificial?',
        'É um humano mesmo que está me respondendo?',
        'Are you a robot?',
    ])('detects identity challenge in "%s"', text => {
        expect(testPatterns(text, IDENTITY_CHALLENGE_PATTERNS_TEST)).toBe(true);
    });

    it.each([
        'Quero agendar um horário para amanhã',
        'Quanto custa o serviço de consórcio?',
        'Vou processar vocês na justiça',
        'Isso é golpe',
    ])('does not flag unrelated message "%s"', text => {
        expect(testPatterns(text, IDENTITY_CHALLENGE_PATTERNS_TEST)).toBe(false);
    });
});
