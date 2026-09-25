import { GoogleCalendarService } from './google-calendar.service';
import { AppointmentEntity } from '@/shared/model/entities/appointment.entity';
import type { GoogleCalendarConnection } from '@/shared/model/repositories/google-calendar.repository.interface';

// Resposta mínima compatível com o que o serviço lê de fetch
function jsonResponse(status: number, body: unknown = {}): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: () => Promise.resolve(body),
        text: () => Promise.resolve(JSON.stringify(body)),
    } as unknown as Response;
}

function connection(): GoogleCalendarConnection {
    return {
        id: 'gcal-t1-p1',
        tenantId: 't1',
        professionalProfileId: 'p1',
        googleUserId: 'google-user',
        refreshToken: 'refresh',
        accessToken: 'access-token',
        // Token válido por bastante tempo: nenhum refresh é disparado
        accessTokenExpiresAt: new Date('2099-01-01T00:00:00.000Z'),
        calendarId: 'primary',
        watchChannelId: null,
        watchResourceId: null,
        watchExpiration: null,
    };
}

function appointment(dateTime: string, duration: number | null = 60): AppointmentEntity {
    return AppointmentEntity.fromPersistence({
        id: 'apt_1',
        tenantId: 't1',
        contactId: 'c1',
        professionalProfileId: 'p1',
        serviceId: 's1',
        dateTime: new Date(dateTime),
        status: 'confirmed',
        totalPrice: 100,
        paymentMethod: null,
        addressSnapshot: null,
        notes: null,
        cancellationReason: null,
        serviceDurationSnapshot: duration,
    });
}

describe('GoogleCalendarService', () => {
    let fetchMock: ReturnType<typeof vi.fn>;
    let service: GoogleCalendarService;
    const originalTz = process.env.TZ;

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T12:00:00.000Z'));
        fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        service = new GoogleCalendarService(
            { refreshAccessToken: vi.fn() } as never,
            { updateTokens: vi.fn() } as never,
        );
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        if (originalTz === undefined) delete process.env.TZ;
        else process.env.TZ = originalTz;
    });

    function lastBody(): Record<string, unknown> {
        const init = fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
        return JSON.parse(init.body as string) as Record<string, unknown>;
    }

    describe('createEventFromAppointment', () => {
        it.each(['UTC', 'America/Sao_Paulo'])(
            'exporta o horário de Brasília como instante real (TZ=%s)',
            async tz => {
                process.env.TZ = tz;
                fetchMock.mockResolvedValue(jsonResponse(200, { id: 'ev_1' }));

                const result = await service.createEventFromAppointment(
                    appointment('2026-09-29T15:00:00.000Z', 60),
                    connection(),
                );

                expect(result).toEqual({ eventId: 'ev_1' });
                const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
                expect(url).toBe('https://www.googleapis.com/calendar/v3/calendars/primary/events');
                expect(init.method).toBe('POST');
                expect(lastBody()).toMatchObject({
                    start: {
                        dateTime: '2026-09-29T18:00:00.000Z',
                        timeZone: 'America/Sao_Paulo',
                    },
                    end: {
                        dateTime: '2026-09-29T19:00:00.000Z',
                        timeZone: 'America/Sao_Paulo',
                    },
                    extendedProperties: { private: { presenciaAppointmentId: 'apt_1' } },
                });
            },
        );

        it('usa 30 minutos quando não há snapshot de duração', async () => {
            fetchMock.mockResolvedValue(jsonResponse(200, { id: 'ev_1' }));

            await service.createEventFromAppointment(
                appointment('2026-09-29T15:00:00.000Z', null),
                connection(),
            );

            expect(lastBody()).toMatchObject({
                end: { dateTime: '2026-09-29T18:30:00.000Z' },
            });
        });
    });
});
