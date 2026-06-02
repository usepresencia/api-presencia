import {
    mergeIntervals,
    subtractIntervals,
    ceilToSlot,
    floorToSlot,
    generateStarts,
    applyOverrunToWorkWindows,
    minutesToIsoDate,
    timeStringToMinutes,
    DISPLAY_SLOT_MINUTES,
    COMPUTE_GRANULARITY_MINUTES,
    type IntervalMinutes,
} from './availability-intervals';

describe('availability-intervals', () => {
    describe('timeStringToMinutes', () => {
        it('parses HH:mm', () => {
            expect(timeStringToMinutes('09:00')).toBe(540);
            expect(timeStringToMinutes('18:00')).toBe(1080);
            expect(timeStringToMinutes('19:00')).toBe(1140);
        });
        it('parses HH:mm:ss', () => {
            expect(timeStringToMinutes('13:30:00')).toBe(810);
        });
    });

    describe('mergeIntervals', () => {
        it('merges overlapping intervals', () => {
            expect(
                mergeIntervals([
                    [0, 60],
                    [30, 90],
                ]),
            ).toEqual([[0, 90]]);
        });
        it('merges adjacent intervals (encostados)', () => {
            expect(
                mergeIntervals([
                    [600, 660],
                    [660, 690],
                ]),
            ).toEqual([[600, 690]]);
        });
        it('keeps disjoint intervals', () => {
            expect(
                mergeIntervals([
                    [540, 600],
                    [810, 900],
                ]),
            ).toEqual([
                [540, 600],
                [810, 900],
            ]);
        });
        it('sorts and merges', () => {
            expect(
                mergeIntervals([
                    [660, 690],
                    [600, 660],
                ]),
            ).toEqual([[600, 690]]);
        });
    });

    describe('subtractIntervals', () => {
        it('removes busy from work', () => {
            const work: Array<[number, number]> = [[540, 720]];
            const busy: Array<[number, number]> = [[600, 660]];
            expect(subtractIntervals(work, busy)).toEqual([
                [540, 600],
                [660, 720],
            ]);
        });
        it('handles multiple work windows and busy', () => {
            const work: Array<[number, number]> = [
                [540, 720],
                [810, 1080],
            ];
            const busy: Array<[number, number]> = [[840, 930]];
            expect(subtractIntervals(work, busy)).toEqual([
                [540, 720],
                [810, 840],
                [930, 1080],
            ]);
        });
        it('allows start exactly at end of busy (fim exclusivo)', () => {
            const work: Array<[number, number]> = [[540, 720]];
            const busy: Array<[number, number]> = [[540, 600]];
            expect(subtractIntervals(work, busy)).toEqual([[600, 720]]);
        });
        it('não junta janelas apenas adjacentes (preserva almoço): [540,720] e [810,1120] ficam separados', () => {
            const work = [
                [540, 720], // morning: 9:00 - 12:00
                [810, 1120], // afternoon: 13:30 - 18:40
            ] as IntervalMinutes[];
            const busy: IntervalMinutes[] = [];
            const free = subtractIntervals(work, busy);
            expect(free).toHaveLength(2);
            expect(free[0]).toEqual([540, 720]);
            expect(free[1]).toEqual([810, 1120]);
            const starts40 = generateStarts(free, 40, DISPLAY_SLOT_MINUTES);
            expect(starts40).toContain(1080);
            expect(starts40.filter((m: number) => m >= 720 && m < 810)).toHaveLength(0);
        });
    });

    describe('ceilToSlot / floorToSlot', () => {
        it('ceilToSlot aligns up', () => {
            expect(ceilToSlot(541, 30)).toBe(570);
            expect(ceilToSlot(540, 30)).toBe(540);
        });
        it('floorToSlot aligns down', () => {
            expect(floorToSlot(599, 30)).toBe(570);
            expect(floorToSlot(600, 30)).toBe(600);
        });
    });

    describe('generateStarts', () => {
        const dateStr = '2025-02-21';

        it('service 120 min, expediente termina 19:00 → start 17:00 deve aparecer', () => {
            const free = [[540, 1140]] as IntervalMinutes[];
            const starts = generateStarts(free, 120, DISPLAY_SLOT_MINUTES);
            expect(starts).toContain(1020);
            expect(minutesToIsoDate(dateStr, 1020)).toMatch(/17:00/);
        });

        it('dois blocos (almoço): não gera no intervalo de pausa', () => {
            const free = [
                [540, 720],
                [810, 1080],
            ] as IntervalMinutes[];
            const starts = generateStarts(free, 60, DISPLAY_SLOT_MINUTES);
            expect(
                starts.every(
                    (m: number) => (m >= 540 && m + 60 <= 720) || (m >= 810 && m + 60 <= 1080),
                ),
            ).toBe(true);
            expect(starts.filter((m: number) => m >= 720 && m < 810)).toHaveLength(0);
        });

        it('serviço 50 min com step 30: lista padrão; step 10: quickFit', () => {
            const free = [[540, 720]] as IntervalMinutes[];
            const standard = generateStarts(free, 50, DISPLAY_SLOT_MINUTES);
            const quickFit = generateStarts(free, 50, COMPUTE_GRANULARITY_MINUTES);
            expect(standard.length).toBeLessThanOrEqual(quickFit.length);
            expect(quickFit).toContain(540);
            expect(quickFit).toContain(550);
        });

        it('sem buffer: permite start exatamente no fim de um agendamento', () => {
            const free = [[600, 720]] as IntervalMinutes[];
            const starts = generateStarts(free, 60, 30);
            expect(starts).toContain(600);
        });

        it('free window smaller than duration returns empty', () => {
            expect(generateStarts([[540, 600]] as IntervalMinutes[], 90, 30)).toEqual([]);
        });

        // Teste de regressão: bug onde endTime=12:00 não gerava slot de 12:00
        // Após applyOverrunToWorkWindows([480,720], 30) → [480, 750]
        // generateStarts deve incluir 720 (12:00)
        it('regressão: slot das 12:00 aparece quando janela vai até 12:00 e serviço 30min (com overrun aplicado)', () => {
            // Simula o que availability-slots.service faz: sempre aplica overrun
            const work = [[480, 720]] as IntervalMinutes[];
            const workWithOverrun = applyOverrunToWorkWindows(work, 30);
            const starts = generateStarts(workWithOverrun, 30, DISPLAY_SLOT_MINUTES);
            expect(starts).toContain(720); // 12:00 deve estar disponível
            expect(starts).toContain(480); // 08:00 começo da manhã
            expect(starts).toContain(690); // 11:30 penúltimo slot
        });

        it('regressão: slot das 18:00 aparece quando janela vai até 18:00 e serviço 30min (com overrun aplicado)', () => {
            const work = [[780, 1080]] as IntervalMinutes[];
            const workWithOverrun = applyOverrunToWorkWindows(work, 30);
            const starts = generateStarts(workWithOverrun, 30, DISPLAY_SLOT_MINUTES);
            expect(starts).toContain(1080); // 18:00 deve estar disponível
        });
    });

    describe('applyOverrunToWorkWindows', () => {
        it('fim do dia: último start 18:00 com serviço 40 min (termina 18:40)', () => {
            const work = [[540, 1080]] as IntervalMinutes[];
            const withOverrun = applyOverrunToWorkWindows(work, 40);
            expect(withOverrun).toEqual([[540, 1120]]);
            const starts = generateStarts(withOverrun, 40, DISPLAY_SLOT_MINUTES);
            expect(starts).toContain(1080);
        });

        it('almoço: manhã até 12:00, tarde 13:30; serviço 90 min → último start 12:00 (termina 13:30)', () => {
            const work = [
                [540, 720],
                [810, 1080],
            ] as IntervalMinutes[];
            const withOverrun = applyOverrunToWorkWindows(work, 90);
            expect(withOverrun[0][1]).toBe(810);
            const starts = generateStarts(withOverrun, 90, DISPLAY_SLOT_MINUTES);
            expect(starts).toContain(720);
        });

        it('almoço: serviço 120 min não pode começar 12:00 (cap em 13:30)', () => {
            const work = [
                [540, 720],
                [810, 1080],
            ] as IntervalMinutes[];
            const withOverrun = applyOverrunToWorkWindows(work, 120);
            expect(withOverrun[0][1]).toBe(810);
            const starts = generateStarts(withOverrun, 120, DISPLAY_SLOT_MINUTES);
            expect(starts.filter((m: number) => m === 720)).toHaveLength(0);
        });

        it('janela tarde 13:30-18:00 com overrun 40 min: applyOverrun retorna [810, 1120], generateStarts inclui 18:00 (1080)', () => {
            const work = [[810, 1080]] as IntervalMinutes[];
            const withOverrun = applyOverrunToWorkWindows(work, 40);
            expect(withOverrun).toEqual([[810, 1120]]);
            const standardStarts = generateStarts(withOverrun, 40, DISPLAY_SLOT_MINUTES);
            const quickFitStarts = generateStarts(withOverrun, 40, COMPUTE_GRANULARITY_MINUTES);
            expect(standardStarts).toContain(1080);
            expect(quickFitStarts).toContain(1080);
        });
    });

    describe('minutesToIsoDate', () => {
        it('produces valid ISO with local date', () => {
            const iso = minutesToIsoDate('2025-02-21', 540);
            expect(iso).toMatch(/2025-02-21/);
            expect(new Date(iso).getUTCHours()).toBeDefined();
        });
    });
});
