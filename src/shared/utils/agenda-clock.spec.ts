import { agendaNow } from './agenda-clock';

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
