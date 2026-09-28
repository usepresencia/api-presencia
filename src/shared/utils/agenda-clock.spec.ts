import { agendaNow, agendaToInstant, startOfAgendaDay } from './agenda-clock';

describe('agendaNow', () => {
    it('converte o instante real UTC para o relogio de parede de Brasilia expresso como UTC', () => {
        const now = new Date('2026-09-25T18:00:00.000Z');

        expect(agendaNow(now).toISOString()).toBe('2026-09-25T15:00:00.000Z');
    });

    it('lida com a virada de dia entre Brasilia e UTC', () => {
        const now = new Date('2026-09-25T02:30:00.000Z');

        expect(agendaNow(now).toISOString()).toBe('2026-09-24T23:30:00.000Z');
    });

    it('preserva os milissegundos do instante original', () => {
        const now = new Date('2026-09-25T18:00:00.123Z');

        expect(agendaNow(now).toISOString()).toBe('2026-09-25T15:00:00.123Z');
    });

    it('usa new Date() como padrao quando nenhum instante e informado', () => {
        const fixedNow = new Date('2026-09-25T18:00:00.000Z');
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(fixedNow);

        try {
            expect(agendaNow().toISOString()).toBe('2026-09-25T15:00:00.000Z');
        } finally {
            vi.useRealTimers();
        }
    });

    it('independe do TZ do processo', () => {
        const originalTz = process.env.TZ;
        process.env.TZ = 'America/New_York';

        try {
            const now = new Date('2026-09-25T18:00:00.000Z');
            expect(agendaNow(now).toISOString()).toBe('2026-09-25T15:00:00.000Z');
        } finally {
            // process.env.TZ = undefined vira a string "undefined" em vez de
            // remover a variável, o que trocaria o fuso usado por outros testes.
            if (originalTz === undefined) {
                delete process.env.TZ;
            } else {
                process.env.TZ = originalTz;
            }
        }
    });
});

describe('agendaToInstant', () => {
    it('converte o relogio de parede de Brasilia (expresso como UTC) no instante real', () => {
        const agendaDate = new Date('2026-09-29T15:00:00.000Z');

        expect(agendaToInstant(agendaDate).toISOString()).toBe('2026-09-29T18:00:00.000Z');
    });

    it('lida com a virada de dia entre Brasilia e UTC', () => {
        const agendaDate = new Date('2026-09-24T23:30:00.000Z');

        expect(agendaToInstant(agendaDate).toISOString()).toBe('2026-09-25T02:30:00.000Z');
    });

    it('e o inverso de agendaNow (preserva os milissegundos do instante original)', () => {
        const instant = new Date('2026-09-29T18:00:00.123Z');

        expect(agendaToInstant(agendaNow(instant)).toISOString()).toBe(instant.toISOString());
    });

    it('independe do TZ do processo', () => {
        const originalTz = process.env.TZ;
        process.env.TZ = 'America/New_York';

        try {
            const agendaDate = new Date('2026-09-29T15:00:00.000Z');
            expect(agendaToInstant(agendaDate).toISOString()).toBe('2026-09-29T18:00:00.000Z');
        } finally {
            if (originalTz === undefined) {
                delete process.env.TZ;
            } else {
                process.env.TZ = originalTz;
            }
        }
    });

    it('usa o relogio fake corretamente quando o Date esta travado', () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

        try {
            const agendaDate = new Date('2026-09-29T15:00:00.000Z');
            expect(agendaToInstant(agendaDate).toISOString()).toBe('2026-09-29T18:00:00.000Z');
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('startOfAgendaDay', () => {
    it('zera hora/minuto/segundo/milissegundo mantendo o dia em UTC', () => {
        const agendaDate = new Date('2026-09-25T15:32:10.500Z');

        expect(startOfAgendaDay(agendaDate).toISOString()).toBe('2026-09-25T00:00:00.000Z');
    });

    it('nao muta a data recebida', () => {
        const agendaDate = new Date('2026-09-25T15:32:10.500Z');

        startOfAgendaDay(agendaDate);

        expect(agendaDate.toISOString()).toBe('2026-09-25T15:32:10.500Z');
    });

    it('combinado com agendaNow acha o inicio do dia de agenda atual, mesmo perto da virada UTC', () => {
        // 22h30 de 25/09 em Brasilia (ja e 26/09 em UTC).
        const now = new Date('2026-09-26T01:30:00.000Z');

        expect(startOfAgendaDay(agendaNow(now)).toISOString()).toBe('2026-09-25T00:00:00.000Z');
    });
});
