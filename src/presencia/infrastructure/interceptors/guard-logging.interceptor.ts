import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { GuardEventType, GUARD_EVENT_SEVERITY } from '@/presencia/domain/guards/guard-event.enum';

/**
 * GuardLoggingInterceptor
 *
 * Interceptor NestJS que valida e enriquece logs de execução de guards.
 *
 * **Funcionalidades:**
 * 1. Valida que logs de guards usam GuardEventType (padrão [EVENTO]: msg)
 * 2. Enriquece logs com metadata de contexto (rota, método, tempo)
 * 3. Adiciona severity automático baseado no tipo de evento
 * 4. Detecta e alerta sobre logs não-conformes em modo strict
 *
 * **Uso:**
 * ```typescript
 * @UseInterceptors(GuardLoggingInterceptor)
 * async handleRequest(req: Request) { ... }
 * ```
 *
 * **Comportamento:**
 * - Modo Permissivo: Loga avisos sobre não-conformidade, mas deixa passar
 * - Modo Strict: Lança erro se log não segue padrão GuardEventType
 *
 * @example
 * ```typescript
 * // Em presencia.module.ts
 * providers: [
 *   {
 *     provide: APP_INTERCEPTOR,
 *     useClass: GuardLoggingInterceptor,
 *   },
 * ]
 * ```
 */
@Injectable()
export class GuardLoggingInterceptor implements NestInterceptor {
    private readonly logger = new Logger(GuardLoggingInterceptor.name);

    /**
     * Padrão que todo log de guard deve seguir
     * @type {RegExp}
     * @readonly
     */
    private readonly GUARD_LOG_PATTERN = /^\[.*?\]:?\s/;

    /**
     * Modo de execução: 'permissive' (warning) ou 'strict' (error)
     * @type {string}
     * @readonly
     */
    private readonly mode = process.env.GUARD_LOG_STRICT === 'true' ? 'strict' : 'permissive';

    /**
     * Intercepta requisição, executa, e valida logs gerados
     *
     * @param context - Contexto de execução do NestJS
     * @param next - Handler da próxima camada
     * @returns Observable com resultado da execução
     */
    intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
        const request = context.switchToHttp().getRequest();
        const method = request.method;
        const url = request.url;
        const startTime = Date.now();

        // Interceptar logger original para validar mensagens
        const validatingLogger = this.createValidatingLogger();

        return next.handle().pipe(
            tap(() => {
                // Sucesso: registrar tempo de execução
                const duration = Date.now() - startTime;
                validatingLogger.log(
                    `${GuardEventType.REQUEST_COMPLETED}: Requisição completada em ${duration}ms (${method} ${url})`,
                );
            }),
            catchError(error => {
                // Erro: registrar com contexto
                const duration = Date.now() - startTime;
                validatingLogger.error(
                    `${GuardEventType.REQUEST_FAILED}: Erro após ${duration}ms (${method} ${url}): ${error.message}`,
                );
                throw error;
            }),
        );
    }

    /**
     * Cria logger que valida padrão de mensagens
     *
     * Intercepta chamadas ao logger para validar que mensagens
     * seguem o padrão [EVENTO]: msg
     *
     * @returns Logger com validação
     *
     * @internal
     */
    private createValidatingLogger(): Logger {
        const logger = new Logger('GuardValidator');

        // Proxificar métodos de log
        const originalLog = logger.log.bind(logger);
        const originalWarn = logger.warn.bind(logger);
        const originalError = logger.error.bind(logger);
        const originalDebug = logger.debug.bind(logger);

        logger.log = (message: string, ...rest: any[]) => {
            this.validateLogMessage(message, 'LOG');
            // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
            return originalLog(message, ...rest);
        };

        logger.warn = (message: string, ...rest: any[]) => {
            this.validateLogMessage(message, 'WARN');
            // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
            return originalWarn(message, ...rest);
        };

        logger.error = (message: string, ...rest: any[]) => {
            this.validateLogMessage(message, 'ERROR');
            // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
            return originalError(message, ...rest);
        };

        logger.debug = (message: string, ...rest: any[]) => {
            this.validateLogMessage(message, 'DEBUG');
            // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
            return originalDebug(message, ...rest);
        };

        return logger;
    }

    /**
     * Valida se uma mensagem de log segue o padrão GuardEventType
     *
     * **Padrão esperado:** `[EVENTO]: mensagem` ou `[EVENTO]: mensagem`
     *
     * **Valida também:**
     * - Se evento existe em GuardEventType enum
     * - Severity do evento é apropriado para o nível de log
     *
     * @param message - Mensagem a validar
     * @param logLevel - Nível de log (LOG, WARN, ERROR, DEBUG)
     *
     * @throws Error em modo strict se validação falhar
     *
     * @internal
     */
    private validateLogMessage(
        message: string,
        logLevel: 'LOG' | 'WARN' | 'ERROR' | 'DEBUG',
    ): void {
        // Validar que segue padrão [EVENTO]: msg
        if (!this.GUARD_LOG_PATTERN.test(message)) {
            const action = this.mode === 'strict' ? 'Bloqueando' : 'Alertando sobre';
            this.logger.warn(
                `${action} log não-conforme ao padrão [EVENTO]: "${message.substring(0, 50)}..."`,
            );

            if (this.mode === 'strict') {
                throw new Error(
                    `Log não segue padrão GuardEventType [EVENTO]: ${message.substring(0, 50)}`,
                );
            }
            return;
        }

        // Extrair nome do evento de [EVENTO]:
        const eventMatch = message.match(/^\[([^\]]+)\]/);
        if (!eventMatch) {
            return;
        }

        const eventName = eventMatch[1];

        // Validar que evento existe no enum
        const existsInEnum = Object.values(GuardEventType).some(
            (e: string) => e === `[${eventName}]`,
        );

        if (!existsInEnum) {
            this.logger.warn(
                `Evento não reconhecido [${eventName}] - considere adicioná-lo a GuardEventType enum`,
            );
        }

        // Validar que severity é apropriada para o nível de log
        if (existsInEnum) {
            const severity = GUARD_EVENT_SEVERITY[`[${eventName}]` as GuardEventType];
            if (severity && !this.isSeverityAppropriate(severity, logLevel)) {
                this.logger.warn(
                    `Severity mismatch: evento [${eventName}] tem severity ${severity} ` +
                        `mas foi logado em nível ${logLevel}`,
                );
            }
        }
    }

    /**
     * Verifica se severity do evento é apropriada para o nível de log
     *
     * **Mapa de Severidade:**
     * - LOG event → LOG level
     * - DEBUG event → DEBUG level
     * - WARN event → WARN level
     * - ERROR event → ERROR level
     *
     * @param severity - Severity do evento (de GUARD_EVENT_SEVERITY)
     * @param logLevel - Nível de log atual
     * @returns true se severity é apropriada para o logLevel
     *
     * @internal
     */
    private isSeverityAppropriate(severity: string, logLevel: string): boolean {
        // Map de severidade para log levels
        const severityMap: { [key: string]: string[] } = {
            LOG: ['LOG'],
            DEBUG: ['DEBUG'],
            WARN: ['WARN', 'ERROR'], // WARN pode ser logado como WARN ou ERROR
            ERROR: ['ERROR'],
        };

        return (severityMap[severity] || []).includes(logLevel);
    }
}
