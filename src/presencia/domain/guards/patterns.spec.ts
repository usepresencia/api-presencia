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
        // Casos isolados: string contém SÓ o trigger sob teste, sem nenhum
        // outro padrão da lista para "carregar" o resultado. Sem isso, um
        // regression no \brob[oô]\b (ou no [eé]...humano) poderia voltar a
        // quebrar sem que o teste percebesse — foi exatamente o que
        // aconteceu com o `\brob[oô]\b/i` original (nunca fechava o boundary
        // contra espaço/pontuação por causa do acento em "ô").
        'Você é um robô?',
        'vc é um robo mesmo',
        'Isso é humano quem está respondendo?',
        // Casos isolados adicionados: "é uma IA" e "robot" (loanword em
        // inglês), que os padrões antigos não cobriam (ver comentários em
        // patterns.ts sobre o boundary acentuado e o "t" de "robot").
        'Você é uma IA?',
        'Isso é um robot?',
    ])('detects identity challenge in "%s"', text => {
        expect(testPatterns(text, IDENTITY_CHALLENGE_PATTERNS_TEST)).toBe(true);
    });

    it.each([
        'Quero agendar um horário para amanhã',
        'Quanto custa o serviço de consórcio?',
        'Vou processar vocês na justiça',
        'Isso é golpe',
        // "ia" verbo comum (pretérito imperfeito de "ir") não pode disparar o
        // padrão de "é/eh/seria uma IA".
        'Eu ia sair mais cedo',
        // "botão" contém "bot", mas o "ã" logo depois não pode contar como
        // fim de palavra pro lookahead negativo do padrão de "bot" isolado.
        'Aperte o botão para confirmar',
    ])('does not flag unrelated message "%s"', text => {
        expect(testPatterns(text, IDENTITY_CHALLENGE_PATTERNS_TEST)).toBe(false);
    });
});
