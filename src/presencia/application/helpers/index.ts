/**
 * Helpers Reutilizáveis do Presencia
 *
 * Centraliza serviços helper que são reutilizados em múltiplas partes do módulo:
 * - PatternMatchingService: Detecção de padrões (legal, abusivo, frustrado)
 * - TextRedactionService: Redação de PII (email, phone, CPF, etc)
 * - DomainEventMapperService: Factory para criar eventos de domínio
 * - ToolExecutionErrorConverterService: Conversão de erros técnicos em mensagens amigáveis
 */

export { PatternMatchingService, type PatternType } from './pattern-matching.service';
export { TextRedactionService, type RedactionType } from './text-redaction.service';
export { DomainEventMapperService, type DomainEvent } from './domain-event-mapper.service';
export {
    ToolExecutionErrorConverterService,
    type ErrorCategory,
} from './tool-execution-error-converter.service';
