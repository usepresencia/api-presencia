/**
 * Pure interval arithmetic for availability: intervals are [start, end) in minutes from midnight (day).
 * No I/O, no Nest dependencies. Used by AvailabilitySlotsService.
 */

export const DISPLAY_SLOT_MINUTES = 30;
export const COMPUTE_GRANULARITY_MINUTES = 5;

export type IntervalMinutes = readonly [start: number, end: number];

/**
 * Parse "HH:mm" or "HH:mm:ss" to minutes from midnight.
 */
export function timeStringToMinutes(s: string): number {
    const parts = s.trim().split(/[:\s]/).map(Number);
    const h = parts[0] ?? 0;
    const m = parts[1] ?? 0;
    return h * 60 + m;
}

/**
 * Minutes from midnight to "HH:mm" (zero-padded).
 */
export function minutesToTimeString(min: number): string {
    const h = Math.floor(min / 60);
    const m = Math.floor(min % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Sort by start, then merge overlapping or adjacent intervals [start, end).
 */
export function mergeIntervals(intervals: IntervalMinutes[]): IntervalMinutes[] {
    if (intervals.length <= 1) return [...intervals];
    const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
    const out: IntervalMinutes[] = [[sorted[0][0], sorted[0][1]]];
    for (let i = 1; i < sorted.length; i++) {
        const [s, e] = sorted[i];
        const last = out[out.length - 1];
        if (s <= last[1]) {
            out[out.length - 1] = [last[0], Math.max(last[1], e)];
        } else {
            out.push([s, e]);
        }
    }
    return out;
}

/**
 * Merge only overlapping intervals (s < last[1]), not merely adjacent.
 * Used when subtracting busy from work so that work windows that only touch
 * (e.g. after overrun cap at lunch) are not merged and lunch stays excluded.
 */
function mergeOverlappingOnly(intervals: IntervalMinutes[]): IntervalMinutes[] {
    if (intervals.length <= 1) return [...intervals];
    const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
    const out: IntervalMinutes[] = [[sorted[0][0], sorted[0][1]]];
    for (let i = 1; i < sorted.length; i++) {
        const [s, e] = sorted[i];
        const last = out[out.length - 1];
        if (s < last[1]) {
            out[out.length - 1] = [last[0], Math.max(last[1], e)];
        } else {
            out.push([s, e]);
        }
    }
    return out;
}

/**
 * Subtract busy intervals from work intervals. work and busy are [start, end) in minutes.
 */
export function subtractIntervals(
    work: IntervalMinutes[],
    busy: IntervalMinutes[],
): IntervalMinutes[] {
    let free: IntervalMinutes[] = mergeOverlappingOnly([...work]);
    for (const [bStart, bEnd] of busy) {
        const next: IntervalMinutes[] = [];
        for (const [wStart, wEnd] of free) {
            if (bEnd <= wStart || bStart >= wEnd) {
                next.push([wStart, wEnd]);
                continue;
            }
            if (bStart > wStart) next.push([wStart, bStart]);
            if (bEnd < wEnd) next.push([bEnd, wEnd]);
        }
        free = mergeOverlappingOnly(next);
    }
    return free;
}

/**
 * Align value up to next multiple of step (for start of slot).
 */
export function ceilToSlot(value: number, step: number): number {
    if (step <= 0) return value;
    const r = value % step;
    return r === 0 ? value : value + (step - r);
}

/**
 * Align value down to previous multiple of step.
 */
export function floorToSlot(value: number, step: number): number {
    if (step <= 0) return value;
    return value - (value % step);
}

/**
 * Generate possible start times (in minutes from midnight) for a given duration within free windows.
 * Each start t must satisfy: t + duration <= end of the free window (interval end exclusive).
 */
export function generateStarts(
    freeWindows: IntervalMinutes[],
    durationMinutes: number,
    stepMinutes: number,
): number[] {
    const starts: number[] = [];
    for (const [s, e] of freeWindows) {
        const lastStart = e - durationMinutes;
        if (lastStart < s) continue;
        const firstStart = ceilToSlot(s, stepMinutes);
        const lastStartAligned = floorToSlot(lastStart, stepMinutes);
        for (let t = firstStart; t <= lastStartAligned; t += stepMinutes) {
            if (t + durationMinutes <= e) starts.push(t);
        }
    }
    return [...new Set(starts)].sort((a, b) => a - b);
}

/**
 * Apply overrun to work windows: for each window with end E and service duration D,
 * effective end = min(E + D, startOfNextWindow). Last window has no next → effective end = E + D.
 */
export function applyOverrunToWorkWindows(
    workWindowsSorted: IntervalMinutes[],
    serviceDurationMinutes: number,
): IntervalMinutes[] {
    if (workWindowsSorted.length === 0) return [];
    const result: IntervalMinutes[] = [];
    for (let i = 0; i < workWindowsSorted.length; i++) {
        const [s, e] = workWindowsSorted[i];
        const nextStart = i + 1 < workWindowsSorted.length ? workWindowsSorted[i + 1][0] : Infinity;
        const effectiveEnd = Math.min(e + serviceDurationMinutes, nextStart);
        result.push([s, effectiveEnd]);
    }
    return result;
}

/**
 * Convert minutes from midnight to ISO datetime string for a given date (YYYY-MM-DD).
 * Uses local date interpretation (no timezone shift).
 */
export function minutesToIsoDate(dateStr: string, minutesFromMidnight: number): string {
    const h = Math.floor(minutesFromMidnight / 60);
    const m = Math.floor(minutesFromMidnight % 60);
    const time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000`;
    const d = new Date(dateStr + 'T' + time);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}
