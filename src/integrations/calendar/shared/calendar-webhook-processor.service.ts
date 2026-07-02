import { Injectable, Inject } from '@nestjs/common';
import { CALENDAR_BLOCK_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { ICalendarBlockRepository } from '@/shared/model/repositories/calendar-block.repository.interface';
import type { CalendarConnection, ICalendarProvider } from '../calendar-provider.interface';

@Injectable()
export class CalendarWebhookProcessorService {
    constructor(
        @Inject(CALENDAR_BLOCK_REPOSITORY)
        private readonly blocks: ICalendarBlockRepository,
    ) {}

    async processChanges(conn: CalendarConnection, provider: ICalendarProvider): Promise<void> {
        const now = new Date();
        const from = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const to = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        const calendarId = conn.calendarId ?? 'primary';

        const events = await provider.fetchEventsInRange(conn, from, to);
        const currentExternalIds = new Set(events.map(ev => ev.externalId));

        for (const ev of events) {
            await this.blocks.upsertBlock({
                tenantId: conn.tenantId,
                professionalProfileId: conn.professionalProfileId,
                source: conn.provider,
                externalEventId: ev.externalId,
                calendarId,
                start: ev.start,
                end: ev.end,
            });
        }

        // Eventos que existiam antes e não vieram mais no fetch (cancelados/apagados
        // na origem) precisam ter seu bloqueio removido — senão o profissional fica
        // marcado como ocupado para sempre naquele horário.
        const existingBlocks = await this.blocks.listBlocksInRange(
            conn.tenantId,
            conn.professionalProfileId,
            from,
            to,
        );
        for (const block of existingBlocks) {
            if (block.source === conn.provider && !currentExternalIds.has(block.externalEventId)) {
                await this.blocks.deleteByExternalEventId(
                    conn.professionalProfileId,
                    block.externalEventId,
                    block.calendarId,
                );
            }
        }
    }
}
