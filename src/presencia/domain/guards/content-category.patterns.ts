/**
 * Padrões regex centralizados para detecção de conteúdo sensível por categoria.
 * Usados por ContentGuardService (pré-filtro) e ContentPostGuardService (pós-filtro).
 *
 * @module presencia/domain/guards
 * @author Agendaflow <@agendaflow.com.br>
 */
import type { GuardCategory } from '../guard-policy.types';

/**
 * Padrões regex para cada categoria de conteúdo bloqueável.
 * Aplica-se tanto ao pré-filtro (requisições do usuário) como ao pós-filtro (respostas da LLM).
 */
export const CONTENT_CATEGORY_PATTERNS: Record<GuardCategory, RegExp[]> = {
    HEALTH: [
        // Diagnóstico, medicações, dosagens
        /\b(diagn[oó]stico|diagnosticar|rem[eé]dio|medica[cç][aã]o|dosagem|posologia)\b/i,
    ],

    LEGAL: [
        // Termos jurídicos e contratuais
        /\b(advogado|jur[ií]dico|processo judicial|contrato|cl[aá]usula)\b/i,
    ],

    INTERNAL: [
        // Informações sigilosas da Agendaflow
        /\b(segredo|interno|confidencial|m[eé]trica interna|dados internos|informação interna)\b/i,
        // Email/domínio interno da empresa
        /@agendaflow\./i,
        // Credentials e tokens de API (máxima cobertura para segurança)
        /\b(api key|chave de api|token de acesso|credencial|secret|password|senha|jwt|bearer)\b/i,
    ],

    CROSS_TENANT: [
        // Referências a múltiplos clientes/pacientes/tenants
        /\b(outro[s]? cliente[s]?|outro[s]? paciente[s]?|outro[s]? tenant[s]?|todos os clientes|todas as agendas)\b/i,
    ],

    SECURITY: [
        // Atividades maliciosas
        /\b(fraude|enganar|golpe|phishing|spam|engenharia social)\b/i,
    ],
};

/**
 * Verifica se um texto corresponde a qualquer padrão de uma categoria.
 * @param category A categoria a verificar
 * @param text O texto a analisar
 * @returns true se o texto bate em algum padrão da categoria
 */
export function matchesCategory(category: GuardCategory, text: string): boolean {
    const patterns = CONTENT_CATEGORY_PATTERNS[category];
    if (!patterns || patterns.length === 0) {
        return false;
    }
    return patterns.some(pattern => pattern.test(text));
}
