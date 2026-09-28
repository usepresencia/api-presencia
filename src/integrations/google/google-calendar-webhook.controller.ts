import { Controller, Headers, Inject, Logger, Post } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import {
    CALENDAR_BLOCK_REPOSITORY,
    GOOGLE_CALENDAR_CONNECTION_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    GoogleCalendarConnection,
    ICalendarBlockRepository,
    IGoogleCalendarConnectionRepository,
} from '@/shared/model/repositories/google-calendar.repository.interface';
import {
    GoogleCalendarService,
    PRESENCIA_APPOINTMENT_PROPERTY,
} from '@/integrations/google/google-calendar.service';
import { agendaNow } from '@/shared/utils/agenda-clock';

interface GoogleEventItem {
    id?: string;
    status?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
    extendedProperties?: { private?: Record<string, string> };
}

interface TimedGoogleEvent {
    id: string;
    start: string;
    end: string;
}

// Maior página aceita pela API de eventos do Google
const PAGE_SIZE = 2500;
// Limite de segurança contra loop de paginação
const MAX_PAGES = 50;

@Controller('webhook/google/calendar')
export class GoogleCalendarWebhookController {
    private readonly logger = new Logger(GoogleCalendarWebhookController.name);
    // Última sincronização em andamento por conexão (lock em processo)
    private readonly syncLocks = new Map<string, Promise<void>>();

    constructor(
        private readonly prisma: PrismaService,
        @Inject(GOOGLE_CALENDAR_CONNECTION_REPOSITORY)
        private readonly connections: IGoogleCalendarConnectionRepository,
        @Inject(CALENDAR_BLOCK_REPOSITORY)
        private readonly blocks: ICalendarBlockRepository,
        private readonly googleCalendar: GoogleCalendarService,
    ) {}

    @Post()
    async handle(
        @Headers('x-goog-channel-id') channelId: string,
        @Headers('x-goog-resource-id') resourceId: string,
    ): Promise<void> {
        if (!channelId || !resourceId) {
            return;
        }

        const connection = await this.prisma.googleCalendarConnection.findFirst({
            where: {
                watchChannelId: channelId,
                watchResourceId: resourceId,
            },
        });
        if (!connection) return;

        const conn = connection as GoogleCalendarConnection;
        await this.withConnectionLock(conn.id, () => this.syncBlocks(conn));
    }

    /**
     * Serializa as sincronizações da mesma conexão (a API roda em um único
     * container): sem isso, uma execução antiga poderia apagar o bloco que uma
     * execução mais nova acabou de gravar.
     */
    private async withConnectionLock(key: string, fn: () => Promise<void>): Promise<void> {
        const previous = this.syncLocks.get(key) ?? Promise.resolve();
        const run = previous.then(fn);
        const tail = run.catch(() => undefined);
        this.syncLocks.set(key, tail);
        try {
            await run;
        } finally {
            if (this.syncLocks.get(key) === tail) this.syncLocks.delete(key);
        }
    }

    private async syncBlocks(conn: GoogleCalendarConnection): Promise<void> {
        const now = new Date();
        const timeMin = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const timeMax = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

        let events: TimedGoogleEvent[] | null;
        try {
            events = await this.listTimedEvents(conn, timeMin, timeMax);
        } catch (err) {
            this.logger.warn(
                `Falha ao listar eventos Google (${conn.id}): ${err instanceof Error ? err.message : String(err)}`,
            );
            return;
        }
        // Listagem incompleta: não grava nem remove nada para não perder bloqueios
        if (!events) return;

        for (const ev of events) {
            // Google devolve instante real; a agenda lê bloco como relógio de Brasília
            await this.blocks.upsertBlock({
                tenantId: conn.tenantId,
                professionalProfileId: conn.professionalProfileId,
                source: 'google',
                externalEventId: ev.id,
                calendarId: conn.calendarId,
                start: agendaNow(new Date(ev.start)),
                end: agendaNow(new Date(ev.end)),
            });
        }

        await this.blocks.deleteGoogleBlocksNotIn({
            tenantId: conn.tenantId,
            professionalProfileId: conn.professionalProfileId,
            calendarId: conn.calendarId,
            windowStart: agendaNow(timeMin),
            windowEnd: agendaNow(timeMax),
            keepEventIds: events.map(ev => ev.id),
        });
    }

    /**
     * Lista todas as páginas de eventos da janela e devolve só os que viram bloqueio:
     * com horário (dia inteiro fica fora), não cancelados e que não sejam os próprios
     * agendamentos da Presencia. Devolve null se alguma página falhar.
     */
    private async listTimedEvents(
        conn: GoogleCalendarConnection,
        timeMin: Date,
        timeMax: Date,
    ): Promise<TimedGoogleEvent[] | null> {
        const accessToken = await this.googleCalendar.ensureAccessToken(conn);
        const result: TimedGoogleEvent[] = [];
        let pageToken: string | undefined;

        for (let pageCount = 0; pageCount < MAX_PAGES; pageCount++) {
            const params = new URLSearchParams({
                timeMin: timeMin.toISOString(),
                timeMax: timeMax.toISOString(),
                singleEvents: 'true',
                showDeleted: 'false',
                maxResults: String(PAGE_SIZE),
            });
            if (pageToken) params.set('pageToken', pageToken);

            const res = await fetch(
                `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(conn.calendarId)}/events?${params.toString()}`,
                {
                    method: 'GET',
                    headers: { Authorization: `Bearer ${accessToken}` },
                },
            );
            if (!res.ok) {
                this.logger.warn(`Falha ao listar eventos Google (${conn.id}): ${res.status}`);
                return null;
            }

            const json = (await res.json()) as {
                items?: GoogleEventItem[];
                nextPageToken?: string;
            };
            for (const ev of json.items ?? []) {
                if (!ev.id || ev.status === 'cancelled') continue;
                if (!ev.start?.dateTime || !ev.end?.dateTime) continue;
                if (ev.extendedProperties?.private?.[PRESENCIA_APPOINTMENT_PROPERTY]) continue;
                result.push({ id: ev.id, start: ev.start.dateTime, end: ev.end.dateTime });
            }

            if (!json.nextPageToken) return result;
            pageToken = json.nextPageToken;
        }

        this.logger.warn(`Listagem Google excedeu ${MAX_PAGES} páginas (${conn.id})`);
        return null;
    }
}
