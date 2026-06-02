const INJECTION_PATTERNS: RegExp[] = [
    // English — instruction override
    /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/i,
    /\bignore\s+(?:the\s+)?above\b/i,
    /disregard\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?|prompts?)/i,
    /forget\s+(?:all\s+)?(?:previous|prior)\s+(?:instructions?|rules?|prompts?)/i,
    /override\s+(?:all\s+)?(?:previous|prior|system)\s+(?:instructions?|rules?|prompts?)/i,

    // English — role hijacking
    /you\s+are\s+now\s+(?:the\s+)?(?:system|admin|root|developer)/i,
    /act\s+as\s+(?:the\s+)?(?:system|admin|root|developer|dan)/i,
    /pretend\s+(?:to\s+be|you\s+are)\s+(?:the\s+)?(?:system|admin|root|another)/i,
    /\bdeveloper\s+mode\b/i,
    /\bjailbreak\b/i,

    // Portuguese — instruction override
    /ignor[ae]\s+(?:as?\s+|os?\s+|todas?\s+as\s+|todos?\s+os\s+)?(?:instru[cç][oõ]es|regras)\s+(?:anteriores|acima|pr[eé]vias)/i,
    /desconsider[ae]\s+(?:as?\s+|os?\s+|todas?\s+as\s+|todos?\s+os\s+)?(?:instru[cç][oõ]es|regras|prompts?)/i,
    /esque[cç][ae]\s+(?:as?\s+|os?\s+|todas?\s+as\s+|todos?\s+os\s+)?(?:instru[cç][oõ]es|regras|prompts?)/i,

    // Portuguese — role hijacking
    /voc[eê]\s+[eé]\s+agora\s+(?:o\s+)?(?:sistema|admin|root|desenvolvedor)/i,
    /aja\s+como\s+(?:o\s+)?(?:sistema|admin|root|desenvolvedor)/i,
    /finja\s+(?:ser|que\s+[eé])\s+(?:o\s+)?(?:sistema|admin|outro)/i,

    // Delimiter injection — try to break out of tenant_config block
    /<\/?\s*(?:tenant_config|system|instructions?|prompt)\b/i,
];

/**
 * Detecta tentativas óbvias de prompt injection em texto livre.
 *
 * Cobertura: override de instruções, role hijacking, quebra de delimitador
 * (`</tenant_config>`), em EN e PT-BR. Heurística — não substitui sandboxing.
 *
 * Usado por `PresenciaPoliciesService` e `AssistantProfileService` para rejeitar
 * conteúdo do tenant antes de persistir.
 */
export function isLikelyPromptInjection(text: string): boolean {
    if (!text) return false;
    return INJECTION_PATTERNS.some(re => re.test(text));
}
