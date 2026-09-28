/**
 * True quando o resultado de uma tool, apesar de não ser isError, relata falha de
 * negócio: `{"success": false}` ou `{"error": ...}`. Tools devolvem esses casos
 * como conteúdo para a IA reagir, mas eles não provam que a ação aconteceu.
 */
export function toolPayloadReportsFailure(content: string): boolean {
    try {
        const parsed: unknown = JSON.parse(content);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return false;
        const payload = parsed as { success?: unknown; error?: unknown };
        return payload.success === false || payload.error !== undefined;
    } catch {
        return false;
    }
}
