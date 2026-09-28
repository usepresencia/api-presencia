import { AdvancedToolsProvider } from './advanced-tools.provider';

describe('AdvancedToolsProvider', () => {
    let prisma: {
        appointment: { findUnique: ReturnType<typeof vi.fn>; count: ReturnType<typeof vi.fn> };
        service: { findUnique: ReturnType<typeof vi.fn> };
    };
    let provider: AdvancedToolsProvider;

    beforeEach(() => {
        prisma = {
            appointment: { findUnique: vi.fn(), count: vi.fn().mockResolvedValue(0) },
            service: { findUnique: vi.fn() },
        };
        provider = new AdvancedToolsProvider(prisma as never);
    });

    /**
     * Regressão: a IA respondia com o preço sem casas decimais (ex.: "R$ 50")
     * porque `service.price.toString()` (Decimal do Prisma) não garante 2 casas
     * decimais para valores redondos — o tool result já precisa entregar o
     * valor formatado, sem depender da IA "adivinhar" a formatação.
     */
    describe('getAppointmentDetails', () => {
        it('formata servicePrice como BRL com 2 casas decimais para valor redondo', async () => {
            prisma.appointment.findUnique.mockResolvedValue({
                id: 'apt_1',
                dateTime: new Date('2026-09-21T09:00:00'),
                status: 'confirmed',
                notes: null,
                contact: { name: 'Cesar' },
                service: { name: 'Corte', durationMinutes: 30, price: { toNumber: () => 50 } },
                professionalProfile: { displayName: 'Ana' },
            });

            const result = await provider.getAppointmentDetails('apt_1');

            expect(result.data.servicePrice).toBe('R$ 50,00');
        });

        it('retorna N/A quando o agendamento não tem serviço associado', async () => {
            prisma.appointment.findUnique.mockResolvedValue({
                id: 'apt_1',
                dateTime: new Date('2026-09-21T09:00:00'),
                status: 'confirmed',
                notes: null,
                contact: { name: 'Cesar' },
                service: null,
                professionalProfile: { displayName: 'Ana' },
            });

            const result = await provider.getAppointmentDetails('apt_1');

            expect(result.data.servicePrice).toBe('N/A');
        });
    });

    describe('checkRescheduleAllowed - prazo com o relógio da agenda (Brasília)', () => {
        afterEach(() => {
            vi.useRealTimers();
        });

        it('permite remarcar quando falta 25h em Brasília pro agendamento (prazo de 24h)', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            // 14h em Brasília de hoje = 17h UTC.
            vi.setSystemTime(new Date('2026-09-29T17:00:00.000Z'));

            prisma.appointment.findUnique.mockResolvedValue({
                id: 'apt_1',
                contactId: 'contact_1',
                // 15h em Brasília de amanhã.
                dateTime: new Date('2026-09-30T15:00:00.000Z'),
            });

            const result = await provider.checkRescheduleAllowed('apt_1', '2026-10-01T10:00', {
                rescheduleDeadlineHours: 24,
            });

            expect(result.allowed).toBe(true);
        });

        it('não permite remarcar quando falta 23h em Brasília pro agendamento (prazo de 24h)', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            // 16h em Brasília de hoje = 19h UTC.
            vi.setSystemTime(new Date('2026-09-29T19:00:00.000Z'));

            prisma.appointment.findUnique.mockResolvedValue({
                id: 'apt_1',
                contactId: 'contact_1',
                // 15h em Brasília de amanhã.
                dateTime: new Date('2026-09-30T15:00:00.000Z'),
            });

            const result = await provider.checkRescheduleAllowed('apt_1', '2026-10-01T10:00', {
                rescheduleDeadlineHours: 24,
            });

            expect(result.allowed).toBe(false);
        });
    });

    describe('checkCancellationAllowed - prazo com o relógio da agenda (Brasília)', () => {
        afterEach(() => {
            vi.useRealTimers();
        });

        it('permite cancelar quando falta 25h em Brasília pro agendamento (prazo de 24h)', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(new Date('2026-09-29T17:00:00.000Z'));

            prisma.appointment.findUnique.mockResolvedValue({
                id: 'apt_1',
                dateTime: new Date('2026-09-30T15:00:00.000Z'),
            });

            const result = await provider.checkCancellationAllowed('apt_1', {
                allowCancellation: true,
                cancellationDeadlineHours: 24,
            });

            expect(result.allowed).toBe(true);
        });

        it('não permite cancelar quando falta 23h em Brasília pro agendamento (prazo de 24h)', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(new Date('2026-09-29T19:00:00.000Z'));

            prisma.appointment.findUnique.mockResolvedValue({
                id: 'apt_1',
                dateTime: new Date('2026-09-30T15:00:00.000Z'),
            });

            const result = await provider.checkCancellationAllowed('apt_1', {
                allowCancellation: true,
                cancellationDeadlineHours: 24,
            });

            expect(result.allowed).toBe(false);
        });
    });

    describe('getServiceDetails', () => {
        it('formata price como BRL com 2 casas decimais para valor redondo', async () => {
            prisma.service.findUnique.mockResolvedValue({
                id: 'svc_1',
                name: 'Corte',
                description: '',
                durationMinutes: 30,
                price: { toNumber: () => 50 },
                isActive: true,
                professionalProfile: { displayName: 'Ana' },
            });

            const result = await provider.getServiceDetails('svc_1');

            expect(result.data.price).toBe('R$ 50,00');
        });
    });
});
