import { GoogleCalendarSyncListener } from './google-calendar-sync.listener';
import { GoogleCalendarService } from './google-calendar.service';
import type { IDomainEvent } from '@/presencia/domain/domain-event.types';
import type { GoogleCalendarConnection } from '@/shared/model/repositories/google-calendar.repository.interface';

function jsonResponse(status: number, body: unknown = {}): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: () => Promise.resolve(body),
        text: () => Promise.resolve(JSON.stringify(body)),
    } as unknown as Response;
}

const CONNECTION: GoogleCalendarConnection = {
    id: 'gcal-t1-p1',
    tenantId: 't1',
    professionalProfileId: 'p1',
    googleUserId: 'google-user',
    refreshToken: 'refresh',
    accessToken: 'access-token',
    accessTokenExpiresAt: new Date('2099-01-01T00:00:00.000Z'),
    calendarId: 'primary',
    watchChannelId: null,
    watchResourceId: null,
    watchExpiration: null,
};

// Linha do banco já com o horário ATUAL (depois da remarcação)
function appointmentRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id: 'apt_1',
        tenantId: 't1',
        contactId: 'c1',
        professionalProfileId: 'p1',
        serviceId: 's1',
        dateTime: new Date('2026-10-02T10:00:00.000Z'),
        status: 'confirmed',
        totalPrice: 100,
        paymentMethod: null,
        addressSnapshot: null,
        notes: null,
        cancellationReason: null,
        serviceDurationSnapshot: 60,
        ...overrides,
    };
}

function event(type: IDomainEvent['type'], payload: Record<string, unknown> = {}): IDomainEvent {
    return {
        type,
        tenantId: 't1',
        contactId: 'c1',
        appointmentId: 'apt_1',
        occurredAt: new Date('2026-09-25T12:00:00.000Z'),
        payload,
        source: 'PRESENCIA',
    };
}

const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

describe('GoogleCalendarSyncListener', () => {
    let fetchMock: ReturnType<typeof vi.fn>;
    let prisma: {
        appointment: {
            findUnique: ReturnType<typeof vi.fn>;
            findFirst: ReturnType<typeof vi.fn>;
        };
    };
    let connections: { findByProfessionalProfileId: ReturnType<typeof vi.fn> };
    let listener: GoogleCalendarSyncListener;
    let errorSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T12:00:00.000Z'));
        fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        prisma = {
            appointment: {
                findUnique: vi.fn().mockResolvedValue({ professionalProfileId: 'p1' }),
                findFirst: vi.fn().mockResolvedValue(appointmentRow()),
            },
        };
        connections = { findByProfessionalProfileId: vi.fn().mockResolvedValue(CONNECTION) };
        const googleCalendar = new GoogleCalendarService(
            { refreshAccessToken: vi.fn() } as never,
            connections as never,
        );
        listener = new GoogleCalendarSyncListener(
            prisma as never,
            googleCalendar,
            connections as never,
        );
        errorSpy = vi
            .spyOn((listener as unknown as { logger: { error: () => void } }).logger, 'error')
            .mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    function calls(): Array<{ url: string; method: string; body: unknown }> {
        return fetchMock.mock.calls.map(([url, init]: [string, RequestInit]) => ({
            url,
            method: init.method ?? 'GET',
            body: init.body ? JSON.parse(init.body as string) : undefined,
        }));
    }

    it('APPOINTMENT_CREATED cria o evento', async () => {
        fetchMock.mockResolvedValue(jsonResponse(200, { id: 'ev_1' }));

        await listener.handle(event('APPOINTMENT_CREATED'));

        expect(calls()).toEqual([expect.objectContaining({ url: EVENTS_URL, method: 'POST' })]);
    });

    it('APPOINTMENT_RESCHEDULED com evento existente faz PATCH com o horário atual do banco', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { items: [{ id: 'ev_1' }] }))
            .mockResolvedValueOnce(jsonResponse(200, { id: 'ev_1' }));

        await listener.handle(
            event('APPOINTMENT_RESCHEDULED', {
                previousDateTime: '2026-09-29T15:00:00.000Z',
                newDateTime: '2026-10-02T10:00:00.000Z',
            }),
        );

        const [find, patch] = calls();
        expect(find.method).toBe('GET');
        expect(find.url).toContain('privateExtendedProperty=presenciaAppointmentId%3Dapt_1');
        expect(patch).toEqual({
            url: `${EVENTS_URL}/ev_1`,
            method: 'PATCH',
            body: {
                start: { dateTime: '2026-10-02T13:00:00.000Z', timeZone: 'America/Sao_Paulo' },
                end: { dateTime: '2026-10-02T14:00:00.000Z', timeZone: 'America/Sao_Paulo' },
            },
        });
        expect(calls()).toHaveLength(2);
    });

    it('APPOINTMENT_RESCHEDULED sem evento existente cria um novo', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { items: [] }))
            .mockResolvedValueOnce(jsonResponse(200, { id: 'ev_2' }));

        await listener.handle(event('APPOINTMENT_RESCHEDULED'));

        const [, create] = calls();
        expect(create.url).toBe(EVENTS_URL);
        expect(create.method).toBe('POST');
        expect(create.body).toMatchObject({
            start: { dateTime: '2026-10-02T13:00:00.000Z' },
            extendedProperties: { private: { presenciaAppointmentId: 'apt_1' } },
        });
    });

    it('APPOINTMENT_CANCELLED acha e apaga o evento', async () => {
        prisma.appointment.findFirst.mockResolvedValue(appointmentRow({ status: 'cancelled' }));
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { items: [{ id: 'ev_1' }] }))
            .mockResolvedValueOnce(jsonResponse(204));

        await listener.handle(event('APPOINTMENT_CANCELLED'));

        expect(calls()[1]).toEqual({
            url: `${EVENTS_URL}/ev_1`,
            method: 'DELETE',
            body: undefined,
        });
    });

    it('APPOINTMENT_CANCELLED sem evento no Google não apaga nada', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [] }));

        await listener.handle(event('APPOINTMENT_CANCELLED'));

        expect(calls()).toHaveLength(1);
    });

    it('404 no DELETE não loga erro', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { items: [{ id: 'ev_1' }] }))
            .mockResolvedValueOnce(jsonResponse(404));

        await listener.handle(event('APPOINTMENT_CANCELLED'));

        expect(errorSpy).not.toHaveBeenCalled();
    });

    it('sem conexão Google para o profissional não chama a API', async () => {
        connections.findByProfessionalProfileId.mockResolvedValue(null);

        await listener.handle(event('APPOINTMENT_RESCHEDULED'));
        await listener.handle(event('APPOINTMENT_CANCELLED'));

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('ignora outros tipos de evento', async () => {
        await listener.handle(event('APPOINTMENT_CONFIRMED'));

        expect(prisma.appointment.findUnique).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('erros de rede são logados e não propagam', async () => {
        fetchMock.mockRejectedValue(new Error('network down'));

        await expect(listener.handle(event('APPOINTMENT_CANCELLED'))).resolves.toBeUndefined();
        expect(errorSpy).toHaveBeenCalled();
    });

    describe('agendamento relido já cancelado', () => {
        beforeEach(() => {
            prisma.appointment.findFirst.mockResolvedValue(appointmentRow({ status: 'cancelled' }));
        });

        it('APPOINTMENT_CREATED não cria evento', async () => {
            await listener.handle(event('APPOINTMENT_CREATED'));

            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('APPOINTMENT_RESCHEDULED apaga o evento em vez de atualizar', async () => {
            fetchMock
                .mockResolvedValueOnce(jsonResponse(200, { items: [{ id: 'ev_1' }] }))
                .mockResolvedValueOnce(jsonResponse(204));

            await listener.handle(event('APPOINTMENT_RESCHEDULED'));

            expect(calls().map(c => c.method)).toEqual(['GET', 'DELETE']);
            expect(calls()[1].url).toBe(`${EVENTS_URL}/ev_1`);
        });

        it('APPOINTMENT_RESCHEDULED sem evento não cria nada', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [] }));

            await listener.handle(event('APPOINTMENT_RESCHEDULED'));

            expect(calls().map(c => c.method)).toEqual(['GET']);
        });
    });

    it('APPOINTMENT_CANCELLED apaga todos os eventos com a marca do agendamento', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { items: [{ id: 'ev_1' }, { id: 'ev_2' }] }))
            .mockResolvedValue(jsonResponse(204));

        await listener.handle(event('APPOINTMENT_CANCELLED'));

        const [find, ...deletes] = calls();
        expect(find.url).not.toContain('maxResults=1');
        expect(deletes).toEqual([
            { url: `${EVENTS_URL}/ev_1`, method: 'DELETE', body: undefined },
            { url: `${EVENTS_URL}/ev_2`, method: 'DELETE', body: undefined },
        ]);
    });
});
