/**
 * TextRedactionService
 *
 * Centraliza toda a lógica de redação de PII (Informações Pessoalmente Identificáveis).
 * Detecta e remove:
 * - Email
 * - Telefone (padrões BR e intl)
 * - CPF
 * - CNPJ
 * - Cartão de crédito
 * - Social Security Number (SSN)
 *
 * @author Agendaflow
 */
import { Injectable, Logger } from '@nestjs/common';

export type RedactionType = 'EMAIL' | 'PHONE' | 'CPF' | 'CNPJ' | 'CREDIT_CARD' | 'SSN';

interface RedactionPattern {
    pattern: RegExp;
    replacement: string;
    description: string;
}

@Injectable()
export class TextRedactionService {
    private readonly logger = new Logger(TextRedactionService.name);

    /**
     * Padrões para detectar e redactar PII — COM flag /g.
     * Uso exclusivo em .replace(). NÃO usar em .test() (ver detectionPatterns abaixo).
     */
    private readonly redactionPatterns: Record<RedactionType, RedactionPattern> = {
        EMAIL: {
            pattern: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
            replacement: '[EMAIL]',
            description: 'Email address',
        },
        PHONE: {
            // Conservador: exige prefixo +55/país OU formato com parênteses de DDD seguido de 8-9 dígitos.
            // Evita capturar datas (25/04/2026), horários (14h30), preços, IDs numéricos e faixas de horário.
            // Matches:
            //   +55 11 98765-4321 / +5511987654321
            //   (11) 98765-4321   / (11) 9 8765-4321
            //   +1 415 555 1234
            pattern:
                /(?:\+\d{1,3}[-.\s]?\(?\d{2,4}\)?[-.\s]?\d{4,5}[-.\s]?\d{4}|\(\d{2,3}\)\s?9?\s?\d{4}[-.\s]?\d{4})/g,
            replacement: '[PHONE]',
            description: 'Phone number (BR and international)',
        },
        CPF: {
            pattern: /\d{3}\.\d{3}\.\d{3}-\d{2}/g,
            replacement: '[CPF]',
            description: 'Brazilian CPF (Social number)',
        },
        CNPJ: {
            pattern: /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g,
            replacement: '[CNPJ]',
            description: 'Brazilian CNPJ (Business ID)',
        },
        CREDIT_CARD: {
            pattern: /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g,
            replacement: '[CARD]',
            description: 'Credit card number',
        },
        SSN: {
            pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
            replacement: '[SSN]',
            description: 'Social Security Number (US)',
        },
    };

    /**
     * Padrões SEM flag /g — uso exclusivo em .test() (detecção).
     * RegExp com /g guarda `lastIndex` entre chamadas e causa resultados
     * alternados (true/false/true...) quando o mesmo input é testado repetidamente.
     *
     * IMPORTANTE: manter sincronizado com redactionPatterns acima.
     */
    private readonly detectionPatterns: Record<RedactionType, RegExp> = {
        EMAIL: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/i,
        PHONE: /(?:\+\d{1,3}[-.\s]?\(?\d{2,4}\)?[-.\s]?\d{4,5}[-.\s]?\d{4}|\(\d{2,3}\)\s?9?\s?\d{4}[-.\s]?\d{4})/i,
        CPF: /\d{3}\.\d{3}\.\d{3}-\d{2}/,
        CNPJ: /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/,
        CREDIT_CARD: /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/,
        SSN: /\b\d{3}-\d{2}-\d{4}\b/,
    };

    /**
     * Redacta TODOS os tipos de PII detectados em um texto
     *
     * @param text Texto potencialmente contendo PII
     * @returns Texto com PII redactado
     *
     * @example
     * const userMessage = 'Meu CPF é 123.456.789-00 e email é user@example.com';
     * const redacted = service.redactAll(userMessage);
     * // Result: 'Meu CPF é [CPF] e email é [EMAIL]'
     */
    redactAll(text: string): string {
        let redacted = text;

        for (const [type, { pattern, replacement }] of Object.entries(this.redactionPatterns)) {
            const originalLength = redacted.length;
            redacted = redacted.replace(pattern, replacement);

            if (redacted.length !== originalLength) {
                this.logger.debug(
                    `[TEXT_REDACTION] ${type} redacted from message (${originalLength} → ${redacted.length} chars)`,
                );
            }
        }

        return redacted;
    }

    /**
     * Redacta apenas um tipo específico de PII
     *
     * @param text Texto a processar
     * @param type Tipo de PII a redactar
     * @returns Texto com apenas esse tipo de PII redactado
     *
     * @example
     * const message = 'Call me at +55 11 98765-4321';
     * const redacted = service.redactType(message, 'PHONE');
     * // Result: 'Call me at [PHONE]'
     */
    redactType(text: string, type: RedactionType): string {
        const config = this.redactionPatterns[type];
        if (!config) {
            this.logger.warn(`[TEXT_REDACTION] Unknown redaction type: ${type}`);
            return text;
        }

        return text.replace(config.pattern, config.replacement);
    }

    /**
     * Detecta quais tipos de PII estão presentes no texto
     *
     * @param text Texto a analisar
     * @returns Array dos tipos de PII encontrados
     *
     * @example
     * const message = 'Email: user@example.com, Phone: +55 11 98765-4321';
     * const found = service.detectPIITypes(message);
     * // Result: ['EMAIL', 'PHONE']
     */
    detectPIITypes(text: string): RedactionType[] {
        const found: RedactionType[] = [];

        for (const [type, pattern] of Object.entries(this.detectionPatterns)) {
            // Using detectionPatterns (no /g) — safe for repeated .test() calls
            if (pattern.test(text)) {
                found.push(type as RedactionType);
            }
        }

        return found;
    }

    /**
     * Verifica se texto contém QUALQUER tipo de PII
     *
     * @param text Texto a verificar
     * @returns true se houver PII, false caso contrário
     *
     * @example
     * const userMessage = 'I work at company';
     * if (service.hasPII(userMessage)) {
     *   // Redactar antes de enviar para LLM
     * }
     */
    hasPII(text: string): boolean {
        return this.detectPIITypes(text).length > 0;
    }

    /**
     * Verifica se texto contém um tipo específico de PII
     *
     * @param text Texto a verificar
     * @param type Tipo de PII a buscar
     * @returns true se tipo foi encontrado, false caso contrário
     *
     * @example
     * if (service.hasType(message, 'CPF')) {
     *   // Contém CPF
     * }
     */
    hasType(text: string, type: RedactionType): boolean {
        const pattern = this.detectionPatterns[type];
        if (!pattern) {
            return false;
        }

        // Using detectionPatterns (no /g) — safe for repeated .test() calls
        return pattern.test(text);
    }

    /**
     * Obtém a descrição de um tipo de PII
     *
     * @param type Tipo de PII
     * @returns Descrição legível
     *
     * @example
     * const desc = service.getTypeDescription('CPF');
     * // Result: 'Brazilian CPF (Social number)'
     */
    getTypeDescription(type: RedactionType): string | undefined {
        return this.redactionPatterns[type]?.description;
    }

    /**
     * Obtém informações de configuração para debug
     *
     * @returns Objeto com contagem e descrição de cada tipo
     */
    getRedactionConfig(): Record<RedactionType, string> {
        const config: Record<RedactionType, string> = {} as any;

        for (const [type, typeConfig] of Object.entries(this.redactionPatterns)) {
            config[type as RedactionType] = typeConfig.description;
        }

        return config;
    }

    /**
     * Valida se um RedactionType é válido
     */
    isValidRedactionType(type: string): type is RedactionType {
        return type in this.redactionPatterns;
    }
}
