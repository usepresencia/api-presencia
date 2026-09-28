import { GoogleCalendarWebhookController } from './google-calendar-webhook.controller';
import { GoogleCalendarService } from './google-calendar.service';

function jsonResponse(status: number, body: unknown = {}): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: () => Promise.resolve(body),
        text: () => Promise.resolve(JSON.stringify(body)),
    } as unknown as Response;
}

const CONNECTION_ROW = {
    id: 'gcal-t1-p1',
    tenantId: 't1',
    professionalProfileId: 'p1',
    googleUserId: 'google-user',
    refreshToken: 'refresh',
    accessToken: 'access-token',
    accessTokenExpiresAt: new Date('2099-01-01T00:00:00.000Z'),
    calendarId: 'primary',
    watchChannelId: 'chan_1',
    watchResourceId: 'res_1',
    watchExpiration: null,
};

type GoogleItem = Record<string, unknown>;

function timed(id: string, start: string, end: string, extra: GoogleItem = {}): GoogleItem {
    return {
        id,
        status: 'confirmed',
        start: { dateTime: start },
        end: { dateTime: end },
        ...extra,
    };
}

describe('GoogleCalendarWebhookController', () => {
    let fetchMock: ReturnType<typeof vi.fn>;
    let blocks: {
        upsertBlock: ReturnType<typeof vi.fn>;
        deleteGoogleBlocksNotIn: ReturnType<typeof vi.fn>;
    };
    let controller: GoogleCalendarWebhookController;
    const originalTz = process.env.TZ;

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        // 12h em Brasília (15h UTC)
        vi.setSystemTime(new Date('2026-09-25T15:00:00.000Z'));
        fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const prisma = {
            googleCalendarConnection: { findFirst: vi.fn().mockResolvedValue(CONNECTION_ROW) },
        };
        const connections = { updateTokens: vi.fn() };
        blocks = {
            upsertBlock: vi.fn().mockResolvedValue(undefined),
            deleteGoogleBlocksNotIn: vi.fn().mockResolvedValue(0),
        };
        const googleCalendar = new GoogleCalendarService(
            { refreshAccessToken: vi.fn() } as never,
            connections as never,
        );
        controller = new GoogleCalendarWebhookController(
            prisma as never,
            connections as never,
            blocks as never,
            googleCalendar,
        );
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        if (originalTz === undefined) delete process.env.TZ;
        else process.env.TZ = originalTz;
    });

    function page(items: GoogleItem[], nextPageToken?: string): Response {
        return jsonResponse(200, { items, ...(nextPageToken ? { nextPageToken } : {}) });
    }

    it.each(['UTC', 'America/Sao_Paulo'])(
        'grava o bloco no relógio da agenda (TZ=%s)',
        async tz => {
            process.env.TZ = tz;
            fetchMock.mockResolvedValue(
                page([timed('g1', '2026-09-29T15:00:00-03:00', '2026-09-29T16:00:00-03:00')]),
            );

            await controller.handle('chan_1', 'res_1');

            expect(blocks.upsertBlock).toHaveBeenCalledTimes(1);
            expect(blocks.upsertBlock).toHaveBeenCalledWith({
                tenantId: 't1',
                professionalProfileId: 'p1',
                source: 'google',
                externalEventId: 'g1',
                calendarId: 'primary',
                start: new Date('2026-09-29T15:00:00.000Z'),
                end: new Date('2026-09-29T16:00:00.000Z'),
            });
        },
    );

    it('consulta com showDeleted=false, singleEvents=true e maxResults=2500', async () => {
        fetchMock.mockResolvedValue(page([]));

        await controller.handle('chan_1', 'res_1');

        const url = new URL(fetchMock.mock.calls[0][0] as string);
        expect(url.origin + url.pathname).toBe(
            'https://www.googleapis.com/calendar/v3/calendars/primary/events',
        );
        expect(url.searchParams.get('showDeleted')).toBe('false');
        expect(url.searchParams.get('singleEvents')).toBe('true');
        expect(url.searchParams.get('maxResults')).toBe('2500');
        expect(url.searchParams.get('timeMin')).toBe('2026-09-24T15:00:00.000Z');
        expect(url.searchParams.get('timeMax')).toBe('2026-10-25T15:00:00.000Z');
        expect(url.searchParams.has('pageToken')).toBe(false);
    });

    it('ignora eventos da própria Presencia, cancelados e de dia inteiro', async () => {
        fetchMock.mockResolvedValue(
            page([
                timed('own', '2026-09-29T15:00:00-03:00', '2026-09-29T16:00:00-03:00', {
                    extendedProperties: { private: { presenciaAppointmentId: 'apt_1' } },
                }),
                timed('gone', '2026-09-29T17:00:00-03:00', '2026-09-29T18:00:00-03:00', {
                    status: 'cancelled',
                }),
                {
                    id: 'allday',
                    status: 'confirmed',
                    start: { date: '2026-09-30' },
                    end: { date: '2026-10-01' },
                },
                timed('keep', '2026-09-29T19:00:00-03:00', '2026-09-29T20:00:00-03:00'),
            ]),
        );

        await controller.handle('chan_1', 'res_1');

        expect(blocks.upsertBlock).toHaveBeenCalledTimes(1);
        expect(blocks.upsertBlock.mock.calls[0][0]).toMatchObject({ externalEventId: 'keep' });
        // Os ignorados não entram na lista de mantidos: blocos antigos deles são removidos
        expect(blocks.deleteGoogleBlocksNotIn.mock.calls[0][0].keepEventIds).toEqual(['keep']);
    });

    it('percorre todas as páginas da listagem', async () => {
        fetchMock
            .mockResolvedValueOnce(
                page(
                    [timed('g1', '2026-09-29T15:00:00-03:00', '2026-09-29T16:00:00-03:00')],
                    'tok2',
                ),
            )
            .mockResolvedValueOnce(
                page([timed('g2', '2026-09-30T15:00:00-03:00', '2026-09-30T16:00:00-03:00')]),
            );

        await controller.handle('chan_1', 'res_1');

        expect(fetchMock).toHaveBeenCalledTimes(2);
        const second = new URL(fetchMock.mock.calls[1][0] as string);
        expect(second.searchParams.get('pageToken')).toBe('tok2');
        expect(second.searchParams.get('showDeleted')).toBe('false');
        expect(blocks.upsertBlock.mock.calls.map(c => c[0].externalEventId)).toEqual(['g1', 'g2']);
        expect(blocks.deleteGoogleBlocksNotIn.mock.calls[0][0].keepEventIds).toEqual(['g1', 'g2']);
    });

    it('remove blocos de eventos que sumiram, na janela consultada em relógio da agenda', async () => {
        fetchMock.mockResolvedValue(
            page([timed('g1', '2026-09-29T15:00:00-03:00', '2026-09-29T16:00:00-03:00')]),
        );

        await controller.handle('chan_1', 'res_1');

        expect(blocks.deleteGoogleBlocksNotIn).toHaveBeenCalledWith({
            tenantId: 't1',
            professionalProfileId: 'p1',
            calendarId: 'primary',
            // now-24h e now+30d convertidos para o relógio de Brasília
            windowStart: new Date('2026-09-24T12:00:00.000Z'),
            windowEnd: new Date('2026-10-25T12:00:00.000Z'),
            keepEventIds: ['g1'],
        });
        expect(blocks.deleteGoogleBlocksNotIn.mock.invocationCallOrder[0]).toBeGreaterThan(
            blocks.upsertBlock.mock.invocationCallOrder[0],
        );
    });

    it('listagem vazia remove todos os blocos da janela', async () => {
        fetchMock.mockResolvedValue(jsonResponse(200, {}));

        await controller.handle('chan_1', 'res_1');

        expect(blocks.deleteGoogleBlocksNotIn.mock.calls[0][0].keepEventIds).toEqual([]);
    });

    it('falha na segunda página não grava nem remove nada', async () => {
        fetchMock
            .mockResolvedValueOnce(
                page(
                    [timed('g1', '2026-09-29T15:00:00-03:00', '2026-09-29T16:00:00-03:00')],
                    'tok2',
                ),
            )
            .mockResolvedValueOnce(jsonResponse(500));

        await controller.handle('chan_1', 'res_1');

        expect(blocks.deleteGoogleBlocksNotIn).not.toHaveBeenCalled();
        expect(blocks.upsertBlock).not.toHaveBeenCalled();
    });

    it('erro de rede na listagem não remove nada', async () => {
        fetchMock.mockRejectedValue(new Error('network down'));

        await expect(controller.handle('chan_1', 'res_1')).resolves.toBeUndefined();
        expect(blocks.upsertBlock).not.toHaveBeenCalled();
        expect(blocks.deleteGoogleBlocksNotIn).not.toHaveBeenCalled();
    });

    it('serializa notificações concorrentes da mesma conexão', async () => {
        const order: string[] = [];
        let releaseFirst: (res: Response) => void = () => undefined;
        fetchMock
            .mockImplementationOnce(() => {
                order.push('list-1');
                return new Promise<Response>(resolve => {
                    releaseFirst = resolve;
                });
            })
            .mockImplementationOnce(() => {
                order.push('list-2');
                return Promise.resolve(page([]));
            });
        blocks.deleteGoogleBlocksNotIn.mockImplementation(() => {
            order.push('delete');
            return Promise.resolve(0);
        });

        const first = controller.handle('chan_1', 'res_1');
        const second = controller.handle('chan_1', 'res_1');
        // Dá tempo para a segunda execução tentar listar enquanto a primeira espera
        for (let i = 0; i < 20; i++) await Promise.resolve();
        expect(order).toEqual(['list-1']);

        releaseFirst(page([]));
        await Promise.all([first, second]);

        expect(order).toEqual(['list-1', 'delete', 'list-2', 'delete']);
    });

    it('uma execução com falha não trava as próximas da mesma conexão', async () => {
        fetchMock.mockRejectedValueOnce(new Error('network down')).mockResolvedValueOnce(page([]));

        await controller.handle('chan_1', 'res_1');
        await controller.handle('chan_1', 'res_1');

        expect(blocks.deleteGoogleBlocksNotIn).toHaveBeenCalledTimes(1);
    });
});
