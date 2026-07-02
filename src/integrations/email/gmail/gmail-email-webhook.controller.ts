import { Body, Controller, Logger, Post } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { GmailEmailService } from './gmail-email.service';
import { EmailMeetingExtractorService } from '../shared/email-meeting-extractor.service';
import { EmailMeetingSyncService } from '../shared/email-meeting-sync.service';

interface PubSubBody {
    message?: {
        data?: string;
    };
}

@Controller('webhook/gmail/email')
export class GmailEmailWebhookController {
    private readonly logger = new Logger(GmailEmailWebhookController.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly gmailService: GmailEmailService,
        private readonly extractor: EmailMeetingExtractorService,
        private readonly syncService: EmailMeetingSyncService,
    ) {}

    @Post()
    async handle(@Body() body: PubSubBody): Promise<void> {
        try {
            const encoded = body?.message?.data;
            if (!encoded) return;

            const decoded = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')) as {
                emailAddress?: string;
                historyId?: string;
            };
            if (!decoded.emailAddress) return;

            const conn = await this.prisma.emailIntegrationConnection.findFirst({
                where: { provider: 'gmail', gmailEmailAddress: decoded.emailAddress },
            });
            if (!conn) return;

            // Prisma tipa `provider` como `string`; o domínio exige o literal union.
            const connData = { ...conn, provider: conn.provider as 'gmail' | 'outlook' };
            const messages = await this.gmailService.fetchNewMessages(connData);
            for (const msg of messages) {
                const extraction = await this.extractor.extract(msg);
                if (!extraction) continue;
                await this.syncService.sync(extraction, conn.professionalProfileId, conn.tenantId);
            }
        } catch (err) {
            this.logger.error('[GmailEmailWebhookController] Falha ao processar webhook', err);
        }
    }
}
