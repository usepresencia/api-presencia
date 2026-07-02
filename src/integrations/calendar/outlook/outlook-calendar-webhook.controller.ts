import { Body, Controller, Get, Inject, Logger, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { ICalendarConnectionRepository } from '../calendar-connection.repository.interface';
import { OutlookCalendarProvider } from './outlook-calendar-provider.service';
import { CalendarWebhookProcessorService } from '../shared/calendar-webhook-processor.service';

interface GraphNotificationBody {
    value?: Array<{
        subscriptionId?: string;
        changeType?: string;
    }>;
}

@Controller('webhook/outlook/calendar')
export class OutlookCalendarWebhookController {
    private readonly logger = new Logger(OutlookCalendarWebhookController.name);

    constructor(
        @Inject(CALENDAR_CONNECTION_REPOSITORY)
        private readonly repo: ICalendarConnectionRepository,
        private readonly outlookProvider: OutlookCalendarProvider,
        private readonly processor: CalendarWebhookProcessorService,
    ) {}

    @Get()
    handleValidation(
        @Query('validationToken') validationToken: string,
        @Res() res: Response,
    ): void {
        if (validationToken) {
            res.setHeader('Content-Type', 'text/plain');
            res.status(200).send(validationToken);
        } else {
            res.status(400).send();
        }
    }

    @Post()
    async handle(@Body() body: GraphNotificationBody): Promise<void> {
        for (const notification of body?.value ?? []) {
            if (!notification.subscriptionId) continue;
            try {
                const conn = await this.repo.findByGraphSubscriptionId(notification.subscriptionId);
                if (!conn) continue;
                await this.processor.processChanges(conn, this.outlookProvider);
            } catch (err) {
                this.logger.error(
                    `[OutlookCalendarWebhookController] Falha ao processar notificação`,
                    err,
                );
            }
        }
    }
}
