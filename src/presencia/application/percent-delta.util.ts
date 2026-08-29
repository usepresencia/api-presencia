/** Variação percentual entre dois valores. Null sem baseline (previous falsy). */
export function calcPercentDelta(
    current: number,
    previous: number | null | undefined,
): number | null {
    if (!previous) return null;
    return Math.round(((current - previous) / previous) * 100);
}
