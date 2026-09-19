import { Injectable, Logger } from '@nestjs/common';
import { GuardEventType } from '@/presencia/domain/guards/guard-event.enum';
import { ToolsRegistryService, type ToolsContext } from './tools/tools-registry.service';
import { ToolExecutionErrorConverterService } from './helpers/tool-execution-error-converter.service';
import { LlmSecurityMetricsService } from './observability/llm-security-metrics.service';
import { FallbackStrategiesService } from './fallback-strategies.service';
import type { ToolCall } from '../domain/tools.types';

/**
 * Resultado de execução de uma ferramenta (Tool)
 *
 * Interface que descreve o resultado retornado após tentativa de execução
 * de ferramenta com retry automático.
 *
 * **Possíveis Estados:**
 * 1. `status: 'success'` - Ferramenta executou com sucesso
 *    - `data`: Contém resultado da ferramenta
 *    - `attempts`: Número de tentativas (1-4)
 *    - Exemplo: { status: 'success', data: {...}, attempts: 1 }
 *
 * 2. `status: 'fallback'` - Ferramenta falhou mas resultado alternativo foi gerado
 *    - `data`: Alternativa sugerida
 *    - `message`: Explicação para o usuário
 *    - `attempts`: Número de tentativas realizadas
 *    - Exemplo: { status: 'fallback', data: null, message: 'Serviço indisponível...', attempts: 4 }
 *
 * 3. `status: 'error'` - Ferramenta falhou completamente e não há fallback
 *    - `error`: Mensagem de erro técnico
 *    - `attempts`: Número de tentativas (sempre 4)
 *    - Exemplo: { status: 'error', error: 'Tool failed after 4 attempts', attempts: 4 }
 *
 * @interface ToolResult
 *
 * @example
 * ```typescript
 * // Sucesso
 * const result1: ToolResult = {
 *   status: 'success',
 *   data: { id: '123', name: 'João' },
 *   attempts: 1
 * };
 *
 * // Fallback
 * const result2: ToolResult = {
 *   status: 'fallback',
 *   data: null,
 *   message: 'Serviço temporariamente indisponível, tente mais tarde',
 *   attempts: 4
 * };
 *
 * // Erro
 * const result3: ToolResult = {
 *   status: 'error',
 *   error: 'Tool failed after 4 attempts: Network timeout',
 *   attempts: 4
 * };
 * ```
 */
export interface ToolResult {
    /**
     * Status da execução da ferramenta
     * - 'success': Ferramenta executou com sucesso, data está preenchido
     * - 'fallback': Ferramenta falhou, usar alternativa em data/message
     * - 'error': Ferramenta falhou completamente, sem alternativa
     *
     * @type {'success' | 'fallback' | 'error'}
     */
    status: 'success' | 'fallback' | 'error';

    /**
     * Dados retornados pela ferramenta (ou alternativa em caso de fallback)
     *
     * **Quando preenchido:**
     * - status='success': Resultado real da ferramenta (pode ser qualquer tipo)
     * - status='fallback': Alternativa/fallback sugerido (pode ser null)
     * - status='error': undefined ou null
     *
     * @type {unknown}
     * @optional
     */
    data?: unknown;

    /**
     * Mensagem de contexto para o usuário (usado principalmente em fallbacks)
     *
     * Explica ao usuário por que não pôde executar a ferramenta normalmente
     * e oferece alternativa ou instruções.
     *
     * Exemplos:
     * - "Serviço temporariamente indisponível, tente novamente em alguns minutos"
     * - "Não consegui validar essa data, mas pode tentar outras datas disponíveis"
     *
     * @type {string}
     * @optional
     */
    message?: string;

    /**
     * Detalhes técnicos do erro (se aplicável)
     *
     * **Quando preenchido:**
     * - status='error': Mensagem de erro técnico
     * - status='success' ou 'fallback': undefined
     *
     * Exemplo: "Tool \"get_contact_details\" failed after 4 attempts: Connection timeout"
     *
     * @type {string}
     * @optional
     */
    error?: string;

    /**
     * Número de tentativas realizadas antes de obter resultado
     *
     * Valores possíveis: 1, 2, 3, 4
     * - 1: Sucesso na primeira tentativa (sem retry)
     * - 2: Sucesso após 1 retry (1 falha + 1 sucesso)
     * - 3: Sucesso após 2 retries (2 falhas + 1 sucesso)
     * - 4: Sucesso após 3 retries (3 falhas + 1 sucesso) OU falha final
     *
     * Útil para:
     * - Debug: entender quantas tentativas foram necessárias
     * - Logging: registrar em métricas de resiliência
     * - Decisão: se falhou após 4 tentativas, pode escalar
     *
     * @type {number}
     * @optional
     */
    attempts?: number;
}

/**
 * Erro especializado lançado quando uma ferramenta falha após todas as tentativas
 *
 * **Quando é lançado:**
 * - A ferramenta foi executada `maxAttempts` (4) vezes
 * - Todas as tentativas falharam (mesmo com retry e backoff)
 * - Nenhuma fallback alternativa está disponível
 *
 * **Tratamento Esperado:**
 * - Em nível de controller/handler: escalar para supervisor
 * - Em nível de serviço: registrar erro em logs de auditoria
 * - Em nível de mensagem para usuário: oferecer escalação polida
 *
 * **Diferença de erro genérico:**
 * - Erro genérico: "Connection failed" (transiente, pode resolver em retry)
 * - ToolExecutionError: "Tool failed after 4 attempts" (terminal, não recuperável)
 *
 * @class ToolExecutionError
 * @extends Error
 *
 * @example
 * ```typescript
 * try {
 *   const result = await executor.executeWithRetry('get_contact_details', {
 *     contactId: 'bad-id'
 *   });
 * } catch (error) {
 *   if (error instanceof ToolExecutionError) {
 *     // Conhecemos a causa: ferramenta falhou após 4 tentativas
 *     console.log(`Tentativas: ${error.attempts}`);
 *     console.log(`Último erro: ${error.lastError.message}`);
 *
 *     // Escalar para supervisor
 *     await escalateToSupervisor(error.message);
 *   } else {
 *     // Outro tipo de erro (não é relacionado a execução de tool)
 *     throw error;
 *   }
 * }
 * ```
 */
export class ToolExecutionError extends Error {
    /**
     * Número de tentativas realizadas antes de falhar
     *
     * Sempre será igual a `maxAttempts` (4) porque este erro
     * é lançado apenas quando todas as tentativas falharam.
     *
     * Valores possíveis: 1, 2, 3, 4
     * - Na prática, geralmente será 4 (máximo de tentativas)
     * - Pode ser 1, 2, 3 se houver verificações que falharem antes do máximo
     *
     * @type {number}
     */
    attempts: number;

    /**
     * O último erro encontrado na execução
     *
     * Este é o erro da tentativa final (tentativa `maxAttempts`).
     * Contém informações técnicas sobre por que a ferramenta falhou.
     *
     * Exemplos:
     * - NetworkError: "ECONNREFUSED: Connection refused"
     * - TimeoutError: "Request timeout after 30s"
     * - ValidationError: "Invalid parameter: contactId"
     *
     * @type {Error}
     */
    lastError: Error;

    /**
     * Cria um novo ToolExecutionError
     *
     * **Responsabilidade do Constructor:**
     * 1. Formatar mensagem de erro descritiva
     * 2. Armazenar tentativas realizadas
     * 3. Armazenar último erro para inspeção
     *
     * **Formato de Mensagem:**
     * `Tool "[toolName]" falhou após [attempts] tentativas: [lastError.message]`
     *
     * Exemplo: `Tool "get_contact_details" falhou após 4 tentativas: Connection timeout`
     *
     * @param toolName - Nome da ferramenta que falhou (ex: "get_contact_details")
     * @param lastError - O último erro encontrado (erro da tentativa final)
     * @param attempts - Número de tentativas realizadas (ex: 4)
     *
     * @example
     * ```typescript
     * // Quando ferramenta falha após máximo de tentativas
     * throw new ToolExecutionError(
     *   'get_contact_details',
     *   new Error('Connection timeout'),
     *   4
     * );
     * // Mensagem: 'Tool "get_contact_details" falhou após 4 tentativas: Connection timeout'
     * ```
     */
    constructor(toolName: string, lastError: Error, attempts: number) {
        // Chamar constructor da classe Error com mensagem descritiva
        super(`Tool "${toolName}" falhou após ${attempts} tentativas: ${lastError.message}`);

        // Armazenar número de tentativas para acesso posterior
        this.attempts = attempts;

        // Armazenar último erro para debugging e logging detalhado
        this.lastError = lastError;

        // Necessário para manter prototype chain correto em TypeScript
        Object.setPrototypeOf(this, ToolExecutionError.prototype);
    }
}

/**
 * PresenciaToolsExecutorService
 *
 * Gerencia a execução de ferramentas com retry automático e backoff exponencial.
 * Garante que falhas transientes (rede, timeout) não causem escalação desnecessária.
 *
 * Estratégia de retry:
 * - Tentativa 1: Executa imediatamente
 * - Tentativa 2: Espera 1s, depois tenta
 * - Tentativa 3: Espera 2s, depois tenta
 * - Tentativa 4: Espera 4s, depois tenta
 * - Tentativa 5: Espera 8s, depois tenta
 * - Falha: Lança ToolExecutionError após 4 tentativas
 *
 * @example
 * ```typescript
 * const result = await executor.executeWithRetry(
 *   'get_contact_details',
 *   { contactId: '123' }
 * );
 *
 * if (result.status === 'success') {
 *   // Usar result.data
 * } else if (result.status === 'fallback') {
 *   // Usar alternativa sugerida em result.message
 * } else {
 *   // Escalar para supervisor
 * }
 * ```
 */
/**
 * NestJS Injectable Service para execução de ferramentas com retry automático
 *
 * **Dependências:**
 * - NestJS Logger: para logging estruturado
 * - Nenhuma dependência de terceiros (usa setTimeout nativo)
 *
 * **Responsabilidades:**
 * 1. Executar ferramentas (tools) com transparência de falha transiente
 * 2. Implementar retry automático com backoff exponencial
 * 3. Prover informações de execução (tentativas, delays, etc)
 *
 * **Thread-Safety:**
 * - Service é stateless (sem estado compartilhado entre requisições)
 * - Seguro para uso concorrente via async/await
 * - Cada requisição tem seu próprio fluxo de retry independente
 */
@Injectable()
export class PresenciaToolsExecutorService {
    // ============================================================================
    // DEPENDÊNCIAS INJETADAS
    // ============================================================================

    /**
     * Logger do NestJS para logging estruturado.
     * Formato: [TIMESTAMP] [LOG_LEVEL] [CONTEXT] Message
     * Contexto: "PresenciaToolsExecutorService"
     */
    private readonly logger = new Logger(PresenciaToolsExecutorService.name);

    // ============================================================================
    // DEPENDÊNCIAS INJETADAS
    // ============================================================================

    constructor(
        private readonly toolsRegistry: ToolsRegistryService,
        private readonly errorConverter: ToolExecutionErrorConverterService,
        private readonly llmMetrics: LlmSecurityMetricsService,
        private readonly fallbackStrategies: FallbackStrategiesService,
    ) {}

    // ============================================================================
    // CONFIGURAÇÃO DE RETRY (CONSTANTS)
    // ============================================================================

    /**
     * Array de delays para backoff exponencial (em milissegundos)
     *
     * Cada tentativa espera um tempo progressivamente maior antes de tentar novamente:
     * - Tentativa 2: aguarda retryDelays[0] = 1000ms (1 segundo)
     * - Tentativa 3: aguarda retryDelays[1] = 2000ms (2 segundos)
     * - Tentativa 4: aguarda retryDelays[2] = 4000ms (4 segundos)
     * - Tentativa 5: aguarda retryDelays[3] = 8000ms (8 segundos)
     *
     * **Total máximo de espera:** 1+2+4+8 = 15 segundos
     *
     * **Estratégia de Backoff:**
     * - Evita sobrecarregar serviço que está em falha
     * - Dá tempo para recuperação de problemas transientes
     * - Exponencial (cada delay é o dobro do anterior)
     *
     * @type {number[]}
     * @readonly
     */
    private readonly retryDelays = [1000, 2000, 4000, 8000];

    /**
     * Número máximo de tentativas permitidas antes de falhar completamente
     *
     * Após esta quantidade de tentativas, a ferramenta é considerada falhada
     * e um ToolExecutionError é lançado para tratamento em nível superior.
     *
     * **Valor:** 4
     * - Tentativa 1: sem delay
     * - Tentativa 2: delay 1s
     * - Tentativa 3: delay 2s
     * - Tentativa 4: delay 4s
     * - Falha: lança erro
     *
     * @type {number}
     * @readonly
     */
    private readonly maxAttempts = 4;

    /**
     * Executa uma ferramenta com retry automático e backoff exponencial
     *
     * Tenta executar a ferramenta. Se falhar, aguarda um tempo exponencial
     * e tenta novamente, até 4 vezes. Se todas falharem, lança ToolExecutionError.
     *
     * **Estratégia de Backoff Exponencial:**
     * - Tentativa 1: Executa imediatamente (delay 0ms)
     * - Tentativa 2: Aguarda 1s antes de tentar
     * - Tentativa 3: Aguarda 2s antes de tentar
     * - Tentativa 4: Aguarda 4s antes de tentar
     * - Tentativa 5: Aguarda 8s antes de tentar
     * - Falha: Lança ToolExecutionError
     *
     * **Casos de Uso:**
     * - Falhas transientes de rede são tratadas automaticamente
     * - Timeout em serviço externo é retentado com espera crescente
     * - Não escalda desnecessariamente para supervisor
     *
     * @param toolCall - ToolCall com id, name e arguments
     * @param context - Contexto de execução (tenantId, contactId, conversationId)
     * @returns Promise com resultado da execução
     *   - status: 'success' se ferramenta executou com sucesso
     *   - status: 'error' se todas as 4 tentativas falharam
     *   - data: Resultado da ferramenta (quando success)
     *   - attempts: Número de tentativas realizadas (1-4)
     * @throws ToolExecutionError se todas as 4 tentativas falharem
     *
     * @example
     * ```typescript
     * const result = await executor.executeWithRetry(
     *   { id: '1', name: 'get_contact_details', arguments: { contactId: 'contact-123' } },
     *   { tenantId: 'tenant-456', contactId: 'contact-123', conversationId: 'conv-789' }
     * );
     * // result = { status: 'success', data: {...}, attempts: 1 }
     * ```
     */
    async executeWithRetry(toolCall: ToolCall, context: ToolsContext): Promise<ToolResult> {
        // Iniciar recursão interna com tentativa número 1
        return this.executeToolWithRetryInternal(toolCall, context, 1);
    }

    /**
     * Implementação interna de retry com tentativas numeradas (RECURSIVA)
     *
     * Este método implementa a lógica recursiva de retry com backoff exponencial.
     * Cada falha incrementa o número de tentativa e aguarda antes de chamar a si mesmo.
     *
     * **Fluxo:**
     * 1. Tenta executar a ferramenta via executeTool()
     * 2. Se sucesso → retorna resultado com status='success'
     * 3. Se falha e attempt < maxAttempts:
     *    - Log de warning com número de tentativa e delay
     *    - Aguarda delayMs milissegundos
     *    - Chama a si mesmo com attempt+1
     * 4. Se falha e attempt >= maxAttempts:
     *    - Log de error
     *    - Lança ToolExecutionError
     *
     * **Exemplo de Execução (com falhas):**
     * ```
     * attempt=1: executeTool fails → sleep(1000ms) → call again
     * attempt=2: executeTool fails → sleep(2000ms) → call again
     * attempt=3: executeTool fails → sleep(4000ms) → call again
     * attempt=4: executeTool fails → throw ToolExecutionError (max attempts reached)
     * ```
     *
     * @internal (Não chamar diretamente; usar executeWithRetry())
     * @param toolCall - ToolCall com id, name e arguments
     * @param context - Contexto de execução (tenantId, contactId, conversationId)
     * @param attempt - Número da tentativa atual (1, 2, 3, ou 4)
     * @returns Promise com resultado de sucesso quando ferramenta executa
     * @throws ToolExecutionError quando attempt >= maxAttempts e ferramenta continua falhando
     */
    private async executeToolWithRetryInternal(
        toolCall: ToolCall,
        context: ToolsContext,
        attempt: number,
    ): Promise<ToolResult> {
        try {
            const result = await this.executeTool(toolCall, context);

            // Se chegou aqui, a ferramenta executou com sucesso
            this.logger.debug(
                `${GuardEventType.TOOL_SUCCESS}: "${toolCall.name}" executado com sucesso na tentativa ${attempt}/${this.maxAttempts}`,
            );

            // Retornar resultado de sucesso com número de tentativas
            return {
                status: 'success',
                data: result,
                attempts: attempt,
            };
        } catch (error) {
            // ============================================================================
            // FASE 2: TRATAMENTO DE ERRO - VERIFICAR SE DEVE FAZER RETRY
            // ============================================================================

            // Erros determinísticos (validação, FK, "not found") nunca mudam de
            // resultado numa segunda tentativa com os mesmos args — só timeout,
            // conexão recusada e afins (isTransient) valem retry. Sem essa checagem,
            // um erro de validação gastava as 4 tentativas (~7s de backoff) só pra
            // chegar no mesmo resultado, atrasando a escalação à toa.
            const isTransient = this.errorConverter.isTransient(error);
            if (attempt >= this.maxAttempts || !isTransient) {
                this.logger.error(
                    `[TOOL_EXECUTION_ERROR]: Tool ${toolCall.name} failed (transient=${isTransient}, attempt=${attempt}/${this.maxAttempts}): ${String(error)}`,
                );

                // ============================================================================
                // FASE 2B: TENTAR ESTRATÉGIA DE FALLBACK
                // ============================================================================

                // Antes de falhar completamente, tentar aplicar uma estratégia de fallback
                const fallbackResult = await this.fallbackStrategies.applyFallback(
                    toolCall,
                    error,
                    {
                        tenantId: context.tenantId,
                        contactId: context.contactId,
                        conversationId: context.conversationId,
                    },
                );

                // Se conseguiu gerar uma estratégia de fallback, retornar como fallback
                if (fallbackResult) {
                    this.logger.warn(
                        `${GuardEventType.TOOL_FALLBACK}: Estratégia de fallback aplicada para "${toolCall.name}"`,
                    );
                    return {
                        status: 'fallback',
                        data: fallbackResult,
                        message: fallbackResult.message,
                        attempts: attempt,
                    };
                }

                // Se não há estratégia de fallback, lançar erro especializado
                throw new ToolExecutionError(
                    toolCall.name,
                    error instanceof Error ? error : new Error(String(error)),
                    attempt,
                );
            }

            // ============================================================================
            // FASE 3: PREPARAR RETRY COM BACKOFF EXPONENCIAL
            // ============================================================================

            // Calcular delay baseado no número de tentativa (backoff exponencial)
            // Índice = attempt - 1 porque tentativa 1 usa índice 0 (delay 1000ms)
            const delayMs = this.retryDelays[attempt - 1];
            const nextAttempt = attempt + 1;

            // Log com informações de retry
            this.logger.warn(
                `${GuardEventType.TOOL_RETRY}: "${toolCall.name}" falhou na tentativa ${attempt}/${this.maxAttempts}. ` +
                    `Aguardando ${delayMs}ms antes de tentar novamente. ` +
                    `Erro: ${error instanceof Error ? error.message : String(error)}`,
            );

            // ============================================================================
            // FASE 4: AGUARDAR E FAZER RETRY
            // ============================================================================

            // Aguardar o tempo de backoff para evitar sobrecarregar serviço
            await this.sleep(delayMs);

            // Chamar a si mesmo recursivamente com número de tentativa incrementado
            return this.executeToolWithRetryInternal(toolCall, context, nextAttempt);
        }
    }

    /**
     * Executa uma ferramenta uma única vez (SEM RETRY). Delega ao ToolsRegistry,
     * que faz validação de schema, execução e métricas. Lança se o registry
     * devolver isError=true para que o loop de retry capture.
     */
    private async executeTool(toolCall: ToolCall, context: ToolsContext): Promise<unknown> {
        this.logger.debug(`[TOOL_EXECUTE] Executing "${toolCall.name}"`);

        const result = await this.toolsRegistry.execute(toolCall, context);

        if (result.isError) {
            throw new Error(result.content);
        }

        return result.content;
    }

    /**
     * Aguarda um tempo específico (sleep/delay) - Bloqueia a execução
     *
     * Implementa um delay simples usando Promise e setTimeout.
     * Usado para implementar backoff exponencial entre tentativas de retry.
     *
     * **Uso:**
     * - Entre tentativas de retry: `await this.sleep(1000)` aguarda 1 segundo
     * - Simulação de latência: `await this.sleep(100)` simula latência de rede
     *
     * **Comportamento:**
     * - Não usa biblioteca externa (setTimeout nativo do Node.js)
     * - Thread-safe (async/await)
     * - Pode ser interrompida (se Promise é rejeitada acima)
     *
     * @internal (Chamado apenas por executeToolWithRetryInternal)
     * @param ms - Milissegundos a aguardar (ex: 1000 = 1 segundo)
     * @returns Promise que resolve após o delay (sem valor)
     *
     * @example
     * ```typescript
     * // Aguardar 1 segundo
     * await this.sleep(1000);
     * console.log('1 segundo passou');
     *
     * // Em loop (backoff crescente)
     * const delays = [1000, 2000, 4000, 8000];
     * for (let i = 0; i < delays.length; i++) {
     *   await this.sleep(delays[i]);
     *   console.log(`Aguardei ${delays[i]}ms antes de tentar novamente`);
     * }
     * ```
     */
    private sleep(ms: number): Promise<void> {
        // Criar nova Promise que resolve após 'ms' milissegundos
        // setTimeout é do Node.js (global), não requer import
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Obtém a configuração atual de retry (delays e máximo de tentativas)
     *
     * Retorna a configuração completa usada para retry automático.
     * Útil para logging, debug, e documentação dinâmica.
     *
     * **Exemplo de Resultado:**
     * ```json
     * {
     *   "maxAttempts": 4,
     *   "delays": [1000, 2000, 4000, 8000],
     *   "maxTotalDelay": 15000
     * }
     * ```
     *
     * **Interpretação:**
     * - `maxAttempts: 4` - Máximo de tentativas antes de falhar
     * - `delays: [1000, 2000, 4000, 8000]` - Delay em ms entre tentativas
     *   - Tentativa 2: aguarda 1s
     *   - Tentativa 3: aguarda 2s
     *   - Tentativa 4: aguarda 4s
     *   - Tentativa 5: aguarda 8s
     * - `maxTotalDelay: 15000` - Tempo máximo total de espera (1+2+4+8 = 15s)
     *
     * **Casos de Uso:**
     * - Debug: entender por que retry está levando muito tempo
     * - Logging: registrar configuração usada
     * - Testes: mockar ou validar configuração
     * - Documentação: gerar documentação dinâmica
     *
     * @returns Objeto com configuração de retry
     *   - maxAttempts: número de tentativas máximas (ex: 4)
     *   - delays: array de delays em ms (ex: [1000, 2000, 4000, 8000])
     *   - maxTotalDelay: soma de todos os delays (ex: 15000ms = 15s)
     *
     * @example
     * ```typescript
     * // Obter configuração
     * const config = executor.getRetryConfig();
     *
     * // Usar em logging
     * logger.info(`Retry config: ${config.maxAttempts} tentativas, ` +
     *   `delay máximo total ${config.maxTotalDelay}ms`);
     * // Output: Retry config: 4 tentativas, delay máximo total 15000ms
     *
     * // Usar em testes
     * const config = executor.getRetryConfig();
     * expect(config.maxAttempts).toBe(4);
     * expect(config.delays).toEqual([1000, 2000, 4000, 8000]);
     *
     * // Usar em documentação dinâmica
     * const doc = `
     *   Máximo de tentativas: ${config.maxAttempts}
     *   Delays entre tentativas: ${config.delays.join(', ')}ms
     *   Tempo total máximo: ${config.maxTotalDelay}ms
     * `;
     * ```
     */
    getRetryConfig() {
        // Retornar configuração de retry para debugging e documentação
        return {
            // Número máximo de tentativas (1-4)
            maxAttempts: this.maxAttempts,
            // Array de delays em ms para cada tentativa
            // Índice 0 (tentativa 2): 1000ms
            // Índice 1 (tentativa 3): 2000ms
            // Índice 2 (tentativa 4): 4000ms
            // Índice 3 (tentativa 5): 8000ms
            delays: this.retryDelays,
            // Soma de todos os delays (tempo máximo total de espera)
            // 1000 + 2000 + 4000 + 8000 = 15000ms = 15 segundos
            maxTotalDelay: this.retryDelays.reduce((a, b) => a + b, 0),
        };
    }
}
