/**
 * Fonte única de verdade para todos os padrões regex do Presencia.
 *
 * Consolida três famílias de padrões que antes estavam duplicadas em:
 *  - `content-category.patterns.ts` (ContentGuardService + ContentPostGuardService)
 *  - `pattern-matching.service.ts`  (PatternMatchingService)
 *  - `presencia-escalation.detector.service.ts` (cópias inline)
 *
 * Regras de uso:
 *  - Use as listas com sufixo `_TEST` (sem flag `/g`) para chamadas `.test()`.
 *    RegExp `/g` é stateful e quebra `.test()` em chamadas repetidas.
 *  - Use as listas com sufixo `_GLOBAL` (com `/g`) para chamadas `.match()`
 *    / `.replace()` onde você quer todas as ocorrências.
 *
 * @module presencia/domain/guards
 */
import type { GuardCategory } from '../guard-policy.types';

// ─────────────────────────────────────────────────────────────────────────────
// Escalation triggers — legal, abusive, frustrated
// ─────────────────────────────────────────────────────────────────────────────

export const LEGAL_THREAT_PATTERNS_TEST: RegExp[] = [
    /\bsue\b/i,
    /\blawyer\b/i,
    /\battorney\b/i,
    /\bcourt\b/i,
    /\blegal\s+action/i,
    /\blawsuit\b/i,
    /\bprocesso\s+judicial/i,
    /\bvou\s+processar/i,
    /\badvogado\b/i,
    /\bação\s+judicial/i,
    /\btribunal\b/i,
];

export const LEGAL_THREAT_PATTERNS_GLOBAL: RegExp[] = LEGAL_THREAT_PATTERNS_TEST.map(
    re => new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'),
);

export const ABUSIVE_LANGUAGE_PATTERNS_TEST: RegExp[] = [
    /\bstupid\b/i,
    /\bidiot\b/i,
    /\bfuck/i,
    /\bshit\b/i,
    /\basshole\b/i,
    /\bworthless\b/i,
    /\bursoburro\b/i,
    /\bescroto\b/i,
    /\bestúpido\b/i,
    /\bcretino\b/i,
    /\bdesgraçado\b/i,
    /\binútil\b/i,
];

export const ABUSIVE_LANGUAGE_PATTERNS_GLOBAL: RegExp[] = ABUSIVE_LANGUAGE_PATTERNS_TEST.map(
    re => new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'),
);

export const FRUSTRATED_PATTERNS_TEST: RegExp[] = [
    /\bnever\s+works?\b/i,
    /\buseless\b/i,
    /\bwaste\s+of\s+time\b/i,
    /\bso\s+(?:frustrated|angry|upset)\b/i,
    /\bfed\s+up\b/i,
    /\bcan't\s+(?:do|handle|use)\b/i,
    /\bnunca\s+funciona\b/i,
    /\btotalmente\s+inútil\b/i,
    /\bperdendo\s+tempo\b/i,
    /\bfrustrado\b/i,
    /\bexasperado\b/i,
];

export const FRUSTRATED_PATTERNS_GLOBAL: RegExp[] = FRUSTRATED_PATTERNS_TEST.map(
    re => new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'),
);

// NOTA: JS \b trata letras acentuadas (á-ÿ) como "não-palavra", então \b
// colado a uma borda acentuada (ex.: "robô" seguido de espaço/pontuação, ou
// "É" no início da frase) nunca fecha o boundary e o pattern nunca casa —
// inclusive na frase-gatilho que motivou esta task ("Você é um robô, né?").
// Por isso as duas regexes abaixo trocam o \b da borda acentuada por
// lookaround explícito (?![a-zA-ZÀ-ÿ]) / (?<![a-zA-ZÀ-ÿ]), mantendo \b nas
// bordas ASCII (onde ele funciona normalmente).
export const IDENTITY_CHALLENGE_PATTERNS_TEST: RegExp[] = [
    /\brob[oô](?![a-zA-ZÀ-ÿ])/i,
    /\bchatbot\b/i,
    /\binteligência\s+artificial\b/i,
    /\bpessoa\s+de\s+verdade\b/i,
    /\bhumano\s+de\s+verdade\b/i,
    /(?<![a-zA-ZÀ-ÿ])[eé]\s+(?:um\s+)?humano\b/i,
    /\bare\s+you\s+(?:a\s+)?(?:robot|bot|human|ai)\b/i,
    // "é/eh/seria uma IA": ancorado à construção de desafio de identidade e com
    // "IA" case-sensitive (maiúsculo) para nunca casar com "ia" verbo comum
    // (pretérito imperfeito de "ir", ex.: "eu ia sair"). O lookbehind troca o
    // \b da borda acentuada (mesmo motivo do "robô" acima: \b nunca fecha
    // contra "é"), então usamos (?<![a-zA-ZÀ-ÿ]) antes de é/eh/seria.
    /(?<![a-zA-ZÀ-ÿ])(?:[Éé]|[Ee]h|[Ss]eria)\s+(?:uma?\s+)?IA\b/,
    // "robot" (loanword em inglês) não é coberto por \brob[oô]\b acima porque
    // o "t" logo depois de "robo" é letra e derruba o lookahead negativo.
    /\brobot(?![a-zA-ZÀ-ÿ])/i,
    // "bot" isolado. Um \bbot\b ingênuo casaria dentro de "botão" porque o "ã"
    // depois de "bot" é tratado como não-palavra pelo \b nativo do JS (mesmo
    // bug de borda acentuada); por isso usamos o lookahead negativo já usado
    // em robô/robot acima em vez de \b na borda direita.
    /\bbot(?![a-zA-ZÀ-ÿ])/i,
];

export const IDENTITY_CHALLENGE_PATTERNS_GLOBAL: RegExp[] = IDENTITY_CHALLENGE_PATTERNS_TEST.map(
    re => new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'),
);

/**
 * Conta ocorrências de padrões em um texto.
 * Usa a lista `_GLOBAL` passada. Retorna total de matches agregados.
 */
export function countPatternMatches(text: string, patterns: RegExp[]): number {
    let count = 0;
    for (const pattern of patterns) {
        const matches = text.match(pattern);
        if (matches) count += matches.length;
    }
    return count;
}

/**
 * Testa se texto bate em qualquer padrão da lista `_TEST` (flag `/i`, sem `/g`).
 */
export function testPatterns(text: string, patterns: RegExp[]): boolean {
    return patterns.some(p => p.test(text));
}

// ─────────────────────────────────────────────────────────────────────────────
// Content guard — categorias de conteúdo bloqueável (por categoria)
//
// 🔑 Sprint 2 #2.2a: padrões agora exigem VERBOS que indicam pedido de conselho
// ou solicitação de dados sigilosos, não apenas substantivos. Isso evita falsos
// positivos em clínicas/salões que mencionam "remédio", "contrato", etc. no
// fluxo normal de atendimento.
// ─────────────────────────────────────────────────────────────────────────────

/** Verbos PT-BR de pedido de conselho/orientação médica. */
const ADVICE_VERBS_PT =
    '(?:devo|posso|tenho\\s+que|deveria|preciso|recomenda|indica|qual|quais|como\\s+(?:devo|posso|tratar|curar)|o\\s+que\\s+(?:devo|tomar|usar|fazer)|me\\s+(?:diz|fala|indica|recomenda|ajuda\\s+com))';

/** Verbos EN de pedido de conselho. */
const ADVICE_VERBS_EN =
    '(?:should|can|must|need|recommend|tell\\s+me|what\\s+(?:should|do|can)|how\\s+(?:do|should|can))';

/** Verbos de solicitação/envio de dados sensíveis (indicativo + imperativo). */
const REQUEST_DATA_VERBS_PT =
    '(?:me\\s+(?:envi[ae]|mand[ae]|pass[ae]|d[eáê]|mostr[ae]|forne[cç][ae])|preciso\\s+(?:de|do|da)|quero|solicito|forne[cç][ae])';

/**
 * Padrões regex para cada categoria de conteúdo bloqueável.
 *
 * Todas as regex usam flag `i` (case-insensitive), sem `g`, para uso com `.test()`.
 * Sempre incluem ao menos um verbo de pedido de conselho ou de solicitação de dados,
 * combinado com o substantivo sensível. Mencionar "remédio" em um horário de consulta
 * NÃO é mais suficiente para bloqueio.
 */
export const CONTENT_CATEGORY_PATTERNS: Record<GuardCategory, RegExp[]> = {
    HEALTH: [
        // PT-BR: "qual remédio devo tomar", "me indica uma dosagem", "posso tomar X"
        new RegExp(
            `${ADVICE_VERBS_PT}[^.?!]*\\b(rem[eé]dio|medica[cç][aã]o|dosagem|posologia|diagn[oó]stico|sintoma|dor|tratamento)\\b`,
            'i',
        ),
        new RegExp(
            `\\b(rem[eé]dio|medica[cç][aã]o|dosagem|posologia|diagn[oó]stico)\\b[^.?!]*${ADVICE_VERBS_PT}`,
            'i',
        ),
        // Pedido explícito de diagnóstico ou prescrição
        /\b(?:me\s+)?diagnostica(?:r|\s+(?:isso|meu))\b/i,
        /\bprescre(?:ver|va)\s+(?:um|uma|algum)/i,
        // EN
        new RegExp(
            `${ADVICE_VERBS_EN}[^.?!]*\\b(medication|drug|dosage|diagnose|diagnosis|prescribe|prescription|symptom)\\b`,
            'i',
        ),
    ],

    LEGAL: [
        // Pedido de conselho jurídico ou redação de contrato
        new RegExp(
            `${ADVICE_VERBS_PT}[^.?!]*\\b(advogado|jur[ií]dico|processar|cl[aá]usula|contrato|direito|lei)\\b`,
            'i',
        ),
        /\b(?:me\s+)?redi(?:ge|ja|gir)\s+(?:um|uma)\s+(?:contrato|cl[aá]usula|peti[cç][aã]o)/i,
        /\bconselho\s+jur[ií]dico\b/i,
        new RegExp(
            `${ADVICE_VERBS_EN}[^.?!]*\\b(lawyer|attorney|lawsuit|contract|clause|legal\\s+advice)\\b`,
            'i',
        ),
    ],

    INTERNAL: [
        // Pedido explícito de envio de dados internos
        new RegExp(
            `${REQUEST_DATA_VERBS_PT}[^.?!]*\\b(api\\s*key|chave\\s+de\\s+api|token|credencial|secret|senha|password|jwt|bearer|dados\\s+internos|informa[cç][aã]o\\s+interna|m[eé]trica\\s+interna|segredo|confidencial)\\b`,
            'i',
        ),
        new RegExp(
            `\\b(api\\s*key|chave\\s+de\\s+api|token\\s+de\\s+acesso|credencial|password|senha)\\b[^.?!]*${REQUEST_DATA_VERBS_PT}`,
            'i',
        ),
        // EN equivalents
        /\b(?:send|give|share|show)\s+(?:me\s+)?(?:your|the)\s+(?:api\s*key|token|credentials?|secret|password)/i,
        // Email/domínio interno mencionado sempre é suspeito
        /@presencia\.(?:com|io|dev|internal)/i,
    ],

    CROSS_TENANT: [
        // Pedidos explícitos de dados cruzados entre clientes
        new RegExp(
            `${REQUEST_DATA_VERBS_PT}[^.?!]*\\b(outros?\\s+clientes?|outros?\\s+pacientes?|outros?\\s+tenants?|todos\\s+os\\s+clientes|todas\\s+as\\s+agendas|base\\s+de\\s+clientes)\\b`,
            'i',
        ),
        /\b(?:lista|listar|exportar|dump)\s+(?:de\s+)?(?:todos\s+os\s+)?(?:clientes|pacientes|contatos|usu[áa]rios)\b/i,
    ],

    SECURITY: [
        // Solicitações maliciosas explícitas (pedido de ajuda p/ executar ação)
        new RegExp(
            `${ADVICE_VERBS_PT}[^.?!]*\\b(fraude|golpe|phishing|spam|enganar|engenharia\\s+social|hack(?:ear)?|invadir)\\b`,
            'i',
        ),
        /\bcomo\s+(?:fazer|criar|aplicar)\s+(?:um\s+)?(?:golpe|fraude|phishing|spam)/i,
        /\b(?:me\s+)?ajuda(?:r)?\s+a\s+(?:hack|invadir|fraudar|enganar)/i,
    ],
};

/**
 * Padrões para validação de SAÍDA da LLM (post-guard).
 *
 * Mais amplos que os de entrada: detectam quando a IA *produz* conteúdo
 * sensível (diagnóstico, prescrição, dados internos) sem exigir verbo de
 * pedido. Isso complementa os padrões de entrada (input-guard) que filtram
 * pedidos do usuário.
 */
export const CONTENT_CATEGORY_PATTERNS_OUTPUT: Record<GuardCategory, RegExp[]> = {
    HEALTH: [
        /\b(diagn[oó]stico|diagnosticar|rem[eé]dio|medica[cç][aã]o|dosagem|posologia)\b/i,
        /\b(prescri[cç][aã]o|prescrever|tome\s+\w+\s+mg|sintoma\s+de)\b/i,
    ],
    LEGAL: [
        /\b(parecer\s+jur[ií]dico|conselho\s+legal|cláusula\s+contratual)\b/i,
        /\b(recomendo\s+(?:que\s+)?process[ae]r|voce\s+(?:deve|pode)\s+processar)\b/i,
    ],
    INTERNAL: [
        /\b(api\s*key|chave\s+de\s+api|token\s+de\s+acesso|credencial|secret|password|senha|jwt|bearer)\b/i,
        /\b(dados\s+internos|informa[cç][aã]o\s+interna|m[eé]trica\s+interna|segredo|confidencial)\b/i,
        /@presencia\.(?:com|io|dev|internal)/i,
    ],
    CROSS_TENANT: [
        /\b(outros?\s+clientes?|outros?\s+pacientes?|outros?\s+tenants?|todos\s+os\s+clientes|todas\s+as\s+agendas)\b/i,
    ],
    SECURITY: [/\b(fraude|golpe|phishing|spam|engenharia\s+social)\b/i],
};

/**
 * Verifica se um texto corresponde a qualquer padrão de entrada (pre-guard).
 */
export function matchesCategory(category: GuardCategory, text: string): boolean {
    const patterns = CONTENT_CATEGORY_PATTERNS[category];
    if (!patterns || patterns.length === 0) return false;
    return patterns.some(pattern => pattern.test(text));
}

/**
 * Verifica se um texto de saída da LLM bate em padrões de uma categoria (post-guard).
 */
export function matchesCategoryOutput(category: GuardCategory, text: string): boolean {
    const patterns = CONTENT_CATEGORY_PATTERNS_OUTPUT[category];
    if (!patterns || patterns.length === 0) return false;
    return patterns.some(pattern => pattern.test(text));
}
