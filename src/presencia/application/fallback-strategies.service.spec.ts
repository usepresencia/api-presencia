import { FallbackStrategiesService } from './fallback-strategies.service';

describe('FallbackStrategiesService: conflito de horário oferece um horário so', () => {
    let prisma: Record<string, unknown>;
    let availabilitySlotsService: { getAvailableSlots: ReturnType<typeof vi.fn> };
    let service: FallbackStrategiesService;

    const toolCall = {
        id: 'call_1',
        name: 'create_appointment',
        arguments: {
            professionalProfileId: 'prof_1',
            serviceId: 'service_1',
            dateTime: '2026-09-29T15:00:00.000Z',
        },
    };
    const error = { code: 'TIME_SLOT_CONFLICT', message: 'Slot is booked' };
    const context = { tenantId: 'tenant_1' };

    beforeEach(() => {
        prisma = {};
        availabilitySlotsService = { getAvailableSlots: vi.fn() };
        service = new FallbackStrategiesService(prisma as never, availabilitySlotsService as never);
    });

    it('retorna apenas um horário alternativo, mesmo havendo vários disponíveis', async () => {
        availabilitySlotsService.getAvailableSlots.mockResolvedValue({
            standardStarts: [
                '2026-09-29T16:00:00.000Z',
                '2026-09-29T17:00:00.000Z',
                '2026-09-29T18:00:00.000Z',
            ],
            quickFitStarts: [],
        });

        const result = await service.applyFallback(toolCall as never, error, context);

        expect(result.alternatives).toHaveLength(1);
        expect(result.alternatives[0]).toEqual(
            expect.objectContaining({ dateTime: '2026-09-29T16:00:00.000Z' }),
        );
    });

    it('a mensagem oferece um horário, sem falar em "alternativas"', async () => {
        availabilitySlotsService.getAvailableSlots.mockResolvedValue({
            standardStarts: [
                '2026-09-29T16:00:00.000Z',
                '2026-09-29T17:00:00.000Z',
                '2026-09-29T18:00:00.000Z',
            ],
            quickFitStarts: [],
        });

        const result = await service.applyFallback(toolCall as never, error, context);

        expect(result.message.toLowerCase()).not.toContain('alternativas');
    });

    it('mantém o comportamento quando não há nenhum horário alternativo', async () => {
        availabilitySlotsService.getAvailableSlots.mockResolvedValue({
            standardStarts: [],
            quickFitStarts: [],
        });

        const result = await service.applyFallback(toolCall as never, error, context);

        expect(result.alternatives).toBeUndefined();
        expect(result.message).toContain('não há outros horários disponíveis');
    });
});
