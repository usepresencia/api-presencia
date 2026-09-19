import {
    PresenciaToolsExecutorService,
    ToolExecutionError,
} from './presencia-tools-executor.service';
import { ToolExecutionErrorConverterService } from './helpers/tool-execution-error-converter.service';

describe('PresenciaToolsExecutorService — classificação de erro no retry', () => {
    let toolsRegistry: { execute: ReturnType<typeof vi.fn> };
    let llmMetrics: { recordToolCall: ReturnType<typeof vi.fn> };
    let fallbackStrategies: { applyFallback: ReturnType<typeof vi.fn> };
    let errorConverter: ToolExecutionErrorConverterService;
    let executor: PresenciaToolsExecutorService;

    const toolCall = { id: 'call_1', name: 'create_appointment', arguments: {} };
    const context = { tenantId: 'tenant_1', contactId: 'contact_1', conversationId: 'conv_1' };

    beforeEach(() => {
        toolsRegistry = { execute: vi.fn() };
        llmMetrics = { recordToolCall: vi.fn() };
        fallbackStrategies = { applyFallback: vi.fn().mockResolvedValue(null) };
        // Instância real (não mock): a classificação de transiência é a lógica
        // sendo testada aqui, não algo que faz sentido mockar.
        errorConverter = new ToolExecutionErrorConverterService();

        executor = new PresenciaToolsExecutorService(
            toolsRegistry as never,
            errorConverter,
            llmMetrics as never,
            fallbackStrategies as never,
        );
    });

    /**
     * Regressão: um erro de violação de FK (determinístico — "Foreign key
     * constraint violated") gastava as 4 tentativas completas (~7s de backoff)
     * antes de escalar, porque o retry não distinguia erro transiente de
     * permanente. Sem essa distinção, todo erro de validação/dados sofre o
     * mesmo atraso desnecessário antes de chegar no fallback/escalação.
     */
    it('não tenta de novo um erro não-transiente (validação) — falha já na 1ª tentativa', async () => {
        toolsRegistry.execute.mockResolvedValue({
            toolCallId: 'call_1',
            content: JSON.stringify({
                error: 'VALIDATION',
                hint: 'Erro ao agendar. Verifique os dados (data, hora, profissional) e tente novamente.',
                tool: 'create_appointment',
            }),
            isError: true,
        });

        await expect(executor.executeWithRetry(toolCall, context)).rejects.toThrow(
            ToolExecutionError,
        );

        expect(toolsRegistry.execute).toHaveBeenCalledTimes(1);
    });

    it('usa o fallback (se houver) em vez de lançar, mesmo em erro não-transiente na 1ª tentativa', async () => {
        toolsRegistry.execute.mockResolvedValue({
            toolCallId: 'call_1',
            content: JSON.stringify({ error: 'VALIDATION', hint: 'x', tool: 'create_appointment' }),
            isError: true,
        });
        fallbackStrategies.applyFallback.mockResolvedValue({ message: 'Tente outro horário' });

        const result = await executor.executeWithRetry(toolCall, context);

        expect(result).toEqual(expect.objectContaining({ status: 'fallback', attempts: 1 }));
        expect(toolsRegistry.execute).toHaveBeenCalledTimes(1);
    });

    it('continua tentando (até maxAttempts) um erro transiente de rede', async () => {
        vi.useFakeTimers();
        try {
            toolsRegistry.execute
                .mockResolvedValueOnce({
                    toolCallId: 'call_1',
                    content: 'ECONNRESET',
                    isError: true,
                })
                .mockResolvedValueOnce({
                    toolCallId: 'call_1',
                    content: JSON.stringify({ ok: true }),
                    isError: false,
                });

            const promise = executor.executeWithRetry(toolCall, context);
            await vi.advanceTimersByTimeAsync(1000);
            const result = await promise;

            expect(result).toEqual(expect.objectContaining({ status: 'success', attempts: 2 }));
            expect(toolsRegistry.execute).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });
});
