import { AdvancedToolsProvider } from './advanced-tools.provider';

describe('AdvancedToolsProvider', () => {
    let prisma: {
        appointment: { findUnique: ReturnType<typeof vi.fn> };
        service: { findUnique: ReturnType<typeof vi.fn> };
    };
    let provider: AdvancedToolsProvider;

    beforeEach(() => {
        prisma = {
            appointment: { findUnique: vi.fn() },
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
