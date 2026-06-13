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

        describe('revelação de IA em português', () => {
            it('detecta "sou um bot"', async () => {
                const result = await guard.validateResponse(
                    'Sou um bot aqui para ajudar',
                    [],
                    null,
                );
                expect(result.isSanitized).toBe(true);
                expect(result.issues).toContain('ai_reveal');
            });

            it('detecta "sou uma IA"', async () => {
                const result = await guard.validateResponse('Sou uma IA e posso ajudar', [], null);
                expect(result.isSanitized).toBe(true);
                expect(result.issues).toContain('ai_reveal');
            });

            it('detecta "fui programado"', async () => {
                const result = await guard.validateResponse(
                    'Fui programado para atender',
                    [],
                    null,
                );
                expect(result.isSanitized).toBe(true);
                expect(result.issues).toContain('ai_reveal');
            });

            it('não sanitiza resposta humana normal em português', async () => {
                const result = await guard.validateResponse(
                    'Olá! Sou a Marina, atendente da clínica. Como posso ajudar?',
                    [],
                    null,
                );
                expect(result.isSanitized).toBe(false);
            });
        });

        describe('detecção de alucinação PT-BR', () => {
            it('detecta frase "de acordo com nossos registros" sem tool results', async () => {
                const result = await guard.validateResponse(
                    'De acordo com nossos registros, seu agendamento é amanhã.',
                    [],
                    null,
                );
                expect(result.isSanitized).toBe(true);
                expect(result.issues).toContain('hallucination');
            });

            it('detecta frase "em nosso sistema" sem tool results', async () => {
                const result = await guard.validateResponse(
                    'Em nosso sistema consta que você já tem um agendamento.',
                    [],
                    null,
                );
                expect(result.isSanitized).toBe(true);
                expect(result.issues).toContain('hallucination');
            });

            it('detecta frase "nossos registros mostram" sem tool results', async () => {
                const result = await guard.validateResponse(
                    'Nossos registros mostram que sua consulta é na sexta.',
                    [],
                    null,
                );
                expect(result.isSanitized).toBe(true);
                expect(result.issues).toContain('hallucination');
            });

            it('NÃO detecta alucinação quando tool results existem', async () => {
                const result = await guard.validateResponse(
                    'De acordo com nossos registros, seu agendamento é amanhã.',
                    ['{"dateTime":"2026-04-16T14:00:00","status":"confirmed"}'],
                    null,
                );
                expect(result.issues).not.toContain('hallucination');
            });

            it('NÃO detecta alucinação em resposta genérica sem frase suspeita', async () => {
                const result = await guard.validateResponse(
                    'Posso ajudar com agendamento, remarcação ou cancelamento.',
                    [],
                    null,
                );
                expect(result.issues).not.toContain('hallucination');
            });
        });

        describe('detectHallucinations com tool results presentes', () => {
            it('não sanitiza frase de dados quando há tool results, mas loga telemetria', async () => {
                const guard = new PostLLMGuard();
                const warnSpy = vi.spyOn(
                    (guard as unknown as { logger: { warn: (m: string) => void } }).logger,
                    'warn',
                );

                const result = await guard.validateResponse(
                    'De acordo com nossos registros, seu horário é às 14h.',
                    ['{"dateTime":"2026-06-13T14:00:00"}'],
                    null,
                );

                expect(result.isSanitized).toBe(false);
                expect(result.issues).toHaveLength(0);
                expect(
                    warnSpy.mock.calls.some(c => String(c[0]).includes('DATA_PHRASE_WITH_TOOLS')),
                ).toBe(true);
            });

            it('mantém o bloqueio quando NÃO há tool results (comportamento atual)', async () => {
                const guard = new PostLLMGuard();
                const result = await guard.validateResponse(
                    'De acordo com nossos registros, seu horário é às 14h.',
                    [],
                    null,
                );
                expect(result.isSanitized).toBe(true);
                expect(result.issues).toContain('hallucination');
            });
        });
    });
});
