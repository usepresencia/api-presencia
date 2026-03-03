const MULTI_MSG_MARKER = '---MSG_BREAK---';
const DEFAULT_MAX_PARTS = 3;

/**
 * Quebra uma resposta da LLM em múltiplas partes de mensagem, usando o marcador
 * ---MSG_BREAK---. Remove espaços extras, descarta partes vazias e aplica um
 * limite máximo de partes.
 *
 * - Se não houver marcador, retorna um array com o texto original (trimado).
 * - Se, após limpeza, não houver partes não vazias, retorna array vazio.
 */
export function splitIntoMessageParts(
    raw: string | null | undefined,
    maxParts: number = DEFAULT_MAX_PARTS,
): string[] {
    if (!raw) return [];
    const text = raw.trim();
    if (!text) return [];

    if (!text.includes(MULTI_MSG_MARKER)) {
        return [text];
    }

    const parts = text
        .split(MULTI_MSG_MARKER)
        .map(p => p.trim())
        .filter(p => p.length > 0);

    if (!parts.length) {
        return [];
    }

    if (parts.length > maxParts) {
        return parts.slice(0, maxParts);
    }

    return parts;
}
