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
/**
 * Marca o início de um bloco de resposta SEM citação, no meio de um texto
 * que também contém blocos `---REPLY:<wamid>---`. Usado quando o turno
 * mistura respostas citadas com uma resposta de texto livre (ex.: rodada
 * com `reply_to_message` + outra tool na mesma rodada, seguida de uma
 * rodada de texto livre respondendo a pergunta que precisou da outra
 * tool) — sem isso, esse texto residual seria fundido no corpo do último
 * bloco `---REPLY:...---` e sairia citando a pergunta errada.
 */
const NO_REPLY_MARKER = '---NO_REPLY---';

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
    const hasNoReplyMarker = lines.some(line => line.trim() === NO_REPLY_MARKER);

    if (!hasReplyMarker && !hasNoReplyMarker) {
        return splitIntoMessageParts(text, maxParts).map(content => ({ content }));
    }

    // `current === null` → nenhum bloco iniciado ainda (texto solto antes do
    // primeiro marcador continua sendo descartado, comportamento preservado).
    // `current = { wamid: 'xxx' }` → bloco iniciado por ---REPLY:xxx---.
    // `current = { wamid: null }` → bloco iniciado por ---NO_REPLY--- (bolha
    // final sem replyToExternalId).
    const blocks: { wamid: string | null; body: string }[] = [];
    let current: { wamid: string | null } | null = null;
    let currentLines: string[] = [];

    const flush = () => {
        if (current !== null) {
            blocks.push({ wamid: current.wamid, body: currentLines.join('\n').trim() });
        }
        currentLines = [];
    };

    for (const line of lines) {
        const trimmed = line.trim();
        const match = REPLY_MARKER_PATTERN.exec(trimmed);
        if (match) {
            flush();
            current = { wamid: match[1] };
        } else if (trimmed === NO_REPLY_MARKER) {
            flush();
            current = { wamid: null };
        } else {
            currentLines.push(line);
        }
    }
    flush();

    const nonEmptyBlocks = blocks.filter(block => block.body);

    // Round 5 fix: o corte global antigo (`bubbles.length > maxParts`) contava
    // bolhas de TODOS os blocos somadas — uma citação que já rendia `maxParts`
    // bolhas sozinha (ex.: 2 parágrafos) podia empurrar a bolha de OUTRA
    // citação pra fora do array, perdendo uma resposta inteira em silêncio
    // (mesma classe de perda do I2, numa camada diferente). Cada bloco já se
    // auto-limita a `maxParts` bolhas via `splitIntoMessageParts(block.body,
    // maxParts)` — então, enquanto o número de blocos distintos couber dentro
    // de `maxParts`, nenhum corte adicional é aplicado (cada citação preserva
    // todas as suas próprias bolhas). Só quando há MAIS blocos distintos do
    // que `maxParts` (cenário do teste "respects maxParts across all REPLY
    // blocks combined") voltamos a truncar pelos primeiros `maxParts` blocos,
    // preservando o comportamento de hoje pra esse caso.
    const includedBlocks =
        nonEmptyBlocks.length > maxParts ? nonEmptyBlocks.slice(0, maxParts) : nonEmptyBlocks;

    const bubbles: ResponseBubble[] = [];
    for (const block of includedBlocks) {
        const subParts = splitIntoMessageParts(block.body, maxParts);
        for (const part of subParts) {
            bubbles.push(
                block.wamid ? { content: part, replyToExternalId: block.wamid } : { content: part },
            );
        }
    }

    return nonEmptyBlocks.length > maxParts && bubbles.length > maxParts
        ? bubbles.slice(0, maxParts)
        : bubbles;
}
