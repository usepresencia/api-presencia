import { FallbackStrategiesService } from './fallback-strategies.service';
import type { ToolCall } from '../domain/tools.types';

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

describe('FallbackStrategiesService - sugestoes de data usam o relogio da agenda (Brasília)', () => {
    let service: FallbackStrategiesService;

    beforeEach(() => {
        service = new FallbackStrategiesService({} as never, {} as never);

        vi.useFakeTimers({ toFake: ['Date'] });
        // 16h em Brasília de hoje = 19h UTC.
        vi.setSystemTime(new Date('2026-09-29T19:00:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('fallbackDateTooFar sugere maxDate a partir do agora de Brasília, não do instante real em UTC', async () => {
        const toolCall: ToolCall = {
            id: 'call_1',
            name: 'create_appointment',
            arguments: {},
        };

        const result = await service.applyFallback(
            toolCall,
            { code: 'DATE_TOO_FAR_FUTURE' },
            {
                tenantId: 'tenant_1',
                policy: { operational: { maxAdvanceBookingDays: 5 } },
            },
        );

        // agora de Brasília (16h) + 5 dias, não o instante real (19h) + 5 dias.
        expect(result.maxDate).toBe('2026-10-04T16:00:00.000Z');
    });

    it('fallbackDateTooClose sugere horários a partir do agora de Brasília, não do instante real em UTC', async () => {
        const toolCall: ToolCall = {
            id: 'call_2',
            name: 'submit_order',
            arguments: {},
        };

        const result = await service.applyFallback(
            toolCall,
            { code: 'DATE_TOO_CLOSE' },
            {
                tenantId: 'tenant_1',
                policy: { operational: { minAdvanceBookingHours: 10 } },
            },
        );

        // agora de Brasília (16h) + 10h e + 34h, não o instante real (19h) + essas horas.
        expect(result.alternatives[0].dateTime).toBe('2026-09-30T02:00:00.000Z');
        expect(result.alternatives[1].dateTime).toBe('2026-10-01T02:00:00.000Z');
    });
});
