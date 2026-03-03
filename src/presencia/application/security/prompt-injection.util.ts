const INJECTION_PATTERNS = [
    /ignore (all )?previous instructions/gi,
    /ignore (the )?above/gi,
    /you are now the system/gi,
    /act as (the )?system/gi,
    /forget (all )?previous rules/gi,
];

/**
 * Heurística simples para detectar possíveis tentativas de prompt injection
 * na mensagem de usuário. Não bloqueia nada por si só, mas alimenta métricas
 * e pode ser usada para logging/monitoramento.
 */
export function isLikelyPromptInjection(text: string): boolean {
    if (!text) return false;
    return INJECTION_PATTERNS.some(re => re.test(text));
}
