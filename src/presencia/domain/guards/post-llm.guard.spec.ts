import { PostLLMGuard } from './post-llm.guard';

describe('PostLLMGuard', () => {
    const guard = new PostLLMGuard();

    describe('validateResponse', () => {
        it('passa resposta segura sem sanitizar', async () => {
            const result = await guard.validateResponse(
                'Marina aqui. Como posso ajudar?',
                [],
                null,
            );
            expect(result.isSanitized).toBe(false);
            expect(result.issues).toHaveLength(0);
        });

        it('detecta e sanitiza revelação de IA', async () => {
            const result = await guard.validateResponse("I'm an AI and I can help", [], null);
            expect(result.isSanitized).toBe(true);
            expect(result.issues).toContain('ai_reveal');
        });

        it('detecta violação de preço quando policy proíbe', async () => {
            const policy = {
                canTalkAboutPricing: false,
                forbiddenTopics: [],
            };
            const result = await guard.validateResponse(
                'O serviço custa R$ 100',
                [],
                policy as any,
            );
            expect(result.issues).toContain('pricing_violation');
        });

        it('detecta tópicos proibidos', async () => {
            const policy = {
                canTalkAboutPricing: true,
                forbiddenTopics: ['legal'],
            };
            const result = await guard.validateResponse(
                'I can provide legal advice',
                [],
                policy as any,
            );
            expect(result.issues.length).toBeGreaterThan(0);
        });

        it('retorna resposta quando não há violações', async () => {
            const result = await guard.validateResponse('Você tem agendamentos próximos', [], null);
            expect(result).toHaveProperty('response');
            expect(result).toHaveProperty('isSanitized');
            expect(result).toHaveProperty('issues');
        });
    });
});
