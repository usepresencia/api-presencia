const MULTI_MSG_MARKER = '---MSG_BREAK---';
const DEFAULT_MAX_PARTS = 3;

/**
 * Tamanho mínimo de uma parte para que o fallback por `\n\n` a considere
 * uma mensagem válida. Evita splits espúrios em listas curtas.
 */
const MIN_PART_LENGTH_FOR_PARAGRAPH_SPLIT = 15;

/**
 * Quebra uma resposta da LLM em múltiplas partes de mensagem.
 *
 * **Estratégia (por prioridade):**
 * 1. Se contém `---MSG_BREAK---`, splita por ele (marcador explícito).
 * 2. Se contém `\n\n` (dupla quebra de linha), splita por ele — simula
 *    como um humano digitaria: cada parágrafo vira uma mensagem separada.
 * 3. Caso contrário, retorna o texto inteiro como uma única mensagem.
 *
 * Remove espaços extras, descarta partes vazias e aplica limite máximo.
 */
export function splitIntoMessageParts(
    raw: string | null | undefined,
    maxParts: number = DEFAULT_MAX_PARTS,
): string[] {
    if (!raw) return [];
    const text = raw.trim();
    if (!text) return [];

    // Estratégia 1: marcador explícito ---MSG_BREAK---
    if (text.includes(MULTI_MSG_MARKER)) {
        return applyMaxParts(
            text
                .split(MULTI_MSG_MARKER)
                .map(p => p.trim())
                .filter(p => p.length > 0),
            maxParts,
        );
    }

    // Estratégia 2: fallback por dupla quebra de linha (\n\n)
    if (text.includes('\n\n')) {
        const paragraphs = text
            .split(/\n\n+/)
            .map(p => p.trim())
            .filter(p => p.length >= MIN_PART_LENGTH_FOR_PARAGRAPH_SPLIT);

        if (paragraphs.length > 0) {
            return applyMaxParts(paragraphs, maxParts);
        }
    }

    // Estratégia 3: mensagem única
    return [text];
}

/** Aplica o limite máximo de partes, retornando array vazio se não houver partes válidas. */
function applyMaxParts(parts: string[], maxParts: number): string[] {
    if (!parts.length) return [];
    const deduped = dedupeConsecutive(parts);
    return deduped.length > maxParts ? deduped.slice(0, maxParts) : deduped;
}

/**
 * Remove partes consecutivas idênticas (ignorando espaços extras e
 * maiúsculas/minúsculas). Evita que a LLM repita a mesma frase em duas
 * mensagens seguidas (observado em respostas de escalação).
 */
function dedupeConsecutive(parts: string[]): string[] {
    const result: string[] = [];
    for (const part of parts) {
        const normalized = part.trim().toLowerCase();
        const prevNormalized =
            result.length > 0 ? result[result.length - 1].trim().toLowerCase() : null;
        if (normalized !== prevNormalized) {
            result.push(part);
        }
    }
    return result;
}

const REPLY_MARKER_PATTERN = /^---REPLY:(.+?)---$/;

export interface ResponseBubble {
    content: string;
    replyToExternalId?: string;
}

export function splitIntoResponseBubbles(
    raw: string | null | undefined,
    maxParts: number = DEFAULT_MAX_PARTS,
): ResponseBubble[] {
    if (!raw) return [];
    const text = raw.trim();
    if (!text) return [];

    const lines = text.split('\n');
    const hasReplyMarker = lines.some(line => REPLY_MARKER_PATTERN.test(line.trim()));

    if (!hasReplyMarker) {
        return splitIntoMessageParts(text, maxParts).map(content => ({ content }));
    }

    const blocks: { wamid: string; body: string }[] = [];
    let currentWamid: string | null = null;
    let currentLines: string[] = [];

    const flush = () => {
        if (currentWamid !== null) {
            blocks.push({ wamid: currentWamid, body: currentLines.join('\n').trim() });
        }
        currentLines = [];
    };

    for (const line of lines) {
        const match = REPLY_MARKER_PATTERN.exec(line.trim());
        if (match) {
            flush();
            currentWamid = match[1];
        } else {
            currentLines.push(line);
        }
    }
    flush();

    const bubbles: ResponseBubble[] = [];
    for (const block of blocks) {
        if (!block.body) continue;
        const subParts = splitIntoMessageParts(block.body, maxParts);
        for (const part of subParts) {
            bubbles.push({ content: part, replyToExternalId: block.wamid });
        }
    }

    return bubbles.length > maxParts ? bubbles.slice(0, maxParts) : bubbles;
}
