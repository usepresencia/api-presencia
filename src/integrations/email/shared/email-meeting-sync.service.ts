import { Injectable } from '@nestjs/common';
import type { MeetingExtraction } from './email-meeting-extractor.service';

@Injectable()
export class EmailMeetingSyncService {
    async sync(
        _extraction: MeetingExtraction,
        _professionalProfileId: string,
        _tenantId: string,
        _provider?: 'gmail-email' | 'outlook-email',
    ): Promise<void> {
        throw new Error('Not implemented yet');
    }
}
