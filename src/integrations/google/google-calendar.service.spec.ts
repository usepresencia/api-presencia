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

    describe('findEventIdByAppointment', () => {
        it('busca pela propriedade privada do agendamento e devolve o id', async () => {
            fetchMock.mockResolvedValue(jsonResponse(200, { items: [{ id: 'ev_9' }] }));

            const id = await service.findEventIdByAppointment(connection(), 'apt 1&x');

            expect(id).toBe('ev_9');
            const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
            expect(init.method).toBe('GET');
            expect(url).toBe(
                'https://www.googleapis.com/calendar/v3/calendars/primary/events' +
                    '?privateExtendedProperty=presenciaAppointmentId%3Dapt%201%26x' +
                    '&showDeleted=false&maxResults=1',
            );
        });

        it('devolve null quando não há evento', async () => {
            fetchMock.mockResolvedValue(jsonResponse(200, { items: [] }));

            expect(await service.findEventIdByAppointment(connection(), 'apt_1')).toBeNull();
        });

        it('devolve null e não lança quando a API falha', async () => {
            fetchMock.mockResolvedValue(jsonResponse(500));

            expect(await service.findEventIdByAppointment(connection(), 'apt_1')).toBeNull();
        });
    });

    describe('findEventIdsByAppointment', () => {
        it('lista todos os eventos da marca do agendamento, paginando', async () => {
            fetchMock
                .mockResolvedValueOnce(
                    jsonResponse(200, {
                        items: [{ id: 'ev_1' }, { id: 'ev_2' }],
                        nextPageToken: 'p2',
                    }),
                )
                .mockResolvedValueOnce(jsonResponse(200, { items: [{ id: 'ev_3' }] }));

            const ids = await service.findEventIdsByAppointment(connection(), 'apt_1');

            expect(ids).toEqual(['ev_1', 'ev_2', 'ev_3']);
            const firstUrl = fetchMock.mock.calls[0][0] as string;
            expect(firstUrl).toBe(
                'https://www.googleapis.com/calendar/v3/calendars/primary/events' +
                    '?privateExtendedProperty=presenciaAppointmentId%3Dapt_1&showDeleted=false',
            );
            expect(fetchMock.mock.calls[1][0] as string).toBe(`${firstUrl}&pageToken=p2`);
        });

        it('devolve lista vazia e não lança quando a API falha', async () => {
            fetchMock.mockResolvedValue(jsonResponse(500));

            expect(await service.findEventIdsByAppointment(connection(), 'apt_1')).toEqual([]);
        });
    });

    describe('updateEventFromAppointment', () => {
        it('faz PATCH com o novo horário no instante real', async () => {
            fetchMock.mockResolvedValue(jsonResponse(200, { id: 'ev_1' }));

            await service.updateEventFromAppointment(
                connection(),
                'ev_1',
                appointment('2026-10-01T09:30:00.000Z', 45),
            );

            const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
            expect(url).toBe(
                'https://www.googleapis.com/calendar/v3/calendars/primary/events/ev_1',
            );
            expect(init.method).toBe('PATCH');
            expect(lastBody()).toEqual({
                start: { dateTime: '2026-10-01T12:30:00.000Z', timeZone: 'America/Sao_Paulo' },
                end: { dateTime: '2026-10-01T13:15:00.000Z', timeZone: 'America/Sao_Paulo' },
            });
        });

        it('não lança quando a API falha', async () => {
            fetchMock.mockResolvedValue(jsonResponse(500));

            await expect(
                service.updateEventFromAppointment(
                    connection(),
                    'ev_1',
                    appointment('2026-10-01T09:30:00.000Z'),
                ),
            ).resolves.toBeUndefined();
        });
    });

    describe('deleteEvent', () => {
        it('faz DELETE no evento', async () => {
            fetchMock.mockResolvedValue(jsonResponse(204));

            await service.deleteEvent(connection(), 'ev_1');

            const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
            expect(url).toBe(
                'https://www.googleapis.com/calendar/v3/calendars/primary/events/ev_1',
            );
            expect(init.method).toBe('DELETE');
        });

        it.each([404, 410])('trata %s como sucesso, sem warn', async status => {
            fetchMock.mockResolvedValue(jsonResponse(status));
            const warn = vi.spyOn(
                (service as unknown as { logger: { warn: () => void } }).logger,
                'warn',
            );

            await service.deleteEvent(connection(), 'ev_1');

            expect(warn).not.toHaveBeenCalled();
        });

        it('loga warn e não lança em outras falhas', async () => {
            fetchMock.mockResolvedValue(jsonResponse(500));
            const warn = vi
                .spyOn((service as unknown as { logger: { warn: () => void } }).logger, 'warn')
                .mockImplementation(() => undefined);

            await expect(service.deleteEvent(connection(), 'ev_1')).resolves.toBeUndefined();
            expect(warn).toHaveBeenCalled();
        });
    });
});
