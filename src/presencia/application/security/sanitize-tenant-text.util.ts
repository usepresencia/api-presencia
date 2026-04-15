import { BadRequestException, Logger } from '@nestjs/common';
import { isLikelyPromptInjection } from './prompt-injection.util';
import { redactTextPII } from './redaction.util';

const logger = new Logger('sanitizeTenantText');

/**
 * Sanitiza texto livre vindo de um admin de tenant antes de persistir
 * (e subsequentemente injetar no system prompt do LLM).
 *
 * Pipeline:
 *  1. Rejeita tentativas óbvias de prompt-injection (EN + PT-BR) com 400
 *  2. Redige PII básica (e-mail, telefone, CPF/CNPJ)
 *  3. Limita comprimento ao `maxLength` informado
 *  4. Remove espaços desnecessários
 *
 * Usar este helper em qualquer serviço que persista texto livre controlado
 * pelo tenant (PresenciaPoliciesService, AssistantProfileService, etc.).
 *
 * @param raw       - Texto bruto recebido do caller
 * @param maxLength - Comprimento máximo após sanitização
 * @param fieldName - Nome do campo (para log e mensagem de erro)
 * @returns Texto sanitizado pronto para persistência
 * @throws BadRequestException se injection for detectada
 */
export function sanitizeTenantText(raw: string, maxLength: number, fieldName: string): string {
    if (!raw) return raw;

    if (isLikelyPromptInjection(raw)) {
        logger.warn(`[SECURITY] Prompt injection detectada em campo "${fieldName}"`);
        throw new BadRequestException(`Conteúdo de ${fieldName} contém padrão não permitido.`);
    }

    return redactTextPII(raw).slice(0, maxLength).trim();
}

/**
 * Variante para arrays de strings (ex.: principles, avoid, forbiddenTopics).
 * Aplica `sanitizeTenantText` a cada elemento e descarta strings vazias.
 */
export function sanitizeTenantTextArray(
    raw: string[],
    maxItemLength: number,
    fieldName: string,
    maxItems?: number,
): string[] {
    if (!raw?.length) return raw;

    if (maxItems !== undefined && raw.length > maxItems) {
        throw new BadRequestException(`${fieldName} excede o máximo de ${maxItems} itens.`);
    }

    return raw
        .map((item, idx) => sanitizeTenantText(item, maxItemLength, `${fieldName}[${idx}]`))
        .filter(Boolean);
}
