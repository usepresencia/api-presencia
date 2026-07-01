import { Injectable, Logger, Inject } from '@nestjs/common';
import { EMAIL_INTEGRATION_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { IEmailIntegrationConnectionRepository } from '@/shared/model/repositories/email-integration.repository.interface';
import { GmailEmailService } from '../gmail/gmail-email.service';
import { OutlookEmailService } from '../outlook/outlook-email.service';
import {
    EmailMeetingExtractorService,
    type MeetingExtraction,
} from './email-meeting-extractor.service';
import { EmailMeetingSyncService } from './email-meeting-sync.service';

export interface EmailQueryParams {
    date_range?: 'today' | 'this_week' | 'next_7_days';
    from_filter?: string;
}

export interface EmailQueryResult {
    results: MeetingExtraction[];
    noConnection: boolean;
}

@Injectable()
export class EmailQueryService {
    private readonly logger = new Logger(EmailQueryService.name);

    constructor(
        @Inject(EMAIL_INTEGRATION_CONNECTION_REPOSITORY)
        private readonly repo: IEmailIntegrationConnectionRepository,
        private readonly gmailService: GmailEmailService,
        private readonly outlookService: OutlookEmailService,
        private readonly extractor: EmailMeetingExtractorService,
        private readonly syncService: EmailMeetingSyncService,
    ) {}

    async query(
        professionalProfileId: string,
        tenantId: string,
        params: EmailQueryParams,
    ): Promise<EmailQueryResult> {
        const connections = await this.repo.findAllByProfessional(tenantId, professionalProfileId);
        if (connections.length === 0) return { results: [], noConnection: true };

        const allExtractions: MeetingExtraction[] = [];

        for (const conn of connections) {
            try {
                if (conn.provider === 'gmail') {
                    const accessToken = await this.gmailService.ensureAccessToken(conn);
                    const gmailQuery = this.buildGmailQuery(params);
                    const res = await fetch(
                        `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(gmailQuery)}&maxResults=20`,
                        { headers: { Authorization: `Bearer ${accessToken}` } },
                    );
                    if (!res.ok) continue;
                    const data = (await res.json()) as { messages?: Array<{ id: string }> };
                    for (const msg of data.messages ?? []) {
                        const content = await this.gmailService.fetchEmailContent(
                            accessToken,
                            msg.id,
                        );
                        if (!content) continue;
                        if (
                            params.from_filter &&
                            !this.matchesFilter(content.from, params.from_filter)
                        )
                            continue;
                        const extraction = await this.extractor.extract(content);
                        if (!extraction) continue;
                        allExtractions.push(extraction);
                        await this.syncService.sync(
                            extraction,
                            professionalProfileId,
                            tenantId,
                            'gmail-email',
                        );
                    }
                } else if (conn.provider === 'outlook') {
                    const accessToken = await this.outlookService.ensureAccessToken(conn);
                    const filter = this.buildGraphFilter(params);
                    const res = await fetch(
                        `https://graph.microsoft.com/v1.0/me/messages?$filter=${encodeURIComponent(filter)}&$top=20&$select=id,subject,body,from,receivedDateTime`,
                        { headers: { Authorization: `Bearer ${accessToken}` } },
                    );
                    if (!res.ok) continue;
                    const data = (await res.json()) as { value?: Array<{ id: string }> };
                    for (const msg of data.value ?? []) {
                        const content = await this.outlookService.fetchEmailContent(
                            accessToken,
                            msg.id,
                        );
                        if (!content) continue;
                        if (
                            params.from_filter &&
                            !this.matchesFilter(content.from, params.from_filter)
                        )
                            continue;
                        const extraction = await this.extractor.extract(content);
                        if (!extraction) continue;
                        allExtractions.push(extraction);
                        await this.syncService.sync(
                            extraction,
                            professionalProfileId,
                            tenantId,
                            'outlook-email',
                        );
                    }
                }
            } catch (err) {
                this.logger.warn(`[EmailQueryService] Falha ao consultar ${conn.provider}`, err);
            }
        }

        return { results: allExtractions, noConnection: false };
    }

    private matchesFilter(from: { name: string; email: string }, filter: string): boolean {
        const lower = filter.toLowerCase();
        return from.name.toLowerCase().includes(lower) || from.email.toLowerCase().includes(lower);
    }

    private buildGmailQuery(params: EmailQueryParams): string {
        const { date_range = 'today' } = params;
        const map: Record<string, string> = {
            today: 'newer_than:1d',
            this_week: 'newer_than:7d',
            next_7_days: 'newer_than:7d',
        };
        const fromPart = params.from_filter ? `from:${params.from_filter} ` : '';
        return `${fromPart}${map[date_range] ?? 'newer_than:1d'}`;
    }

    private buildGraphFilter(params: EmailQueryParams): string {
        const { date_range = 'today' } = params;
        const days = date_range === 'today' ? 1 : 7;
        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
        return `receivedDateTime ge ${since}`;
    }
}
