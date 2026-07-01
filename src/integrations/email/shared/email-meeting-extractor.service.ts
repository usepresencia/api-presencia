import { Injectable } from '@nestjs/common';

export interface EmailContent {
    messageId: string;
    subject: string;
    body: string;
    from: { name: string; email: string };
}

export interface MeetingExtraction {
    meetingUrl: string;
    start: string;
    end: string;
    subject: string;
    action: 'created' | 'updated' | 'cancelled';
    sender: { name: string; email: string };
}

@Injectable()
export class EmailMeetingExtractorService {
    async extract(_email: EmailContent): Promise<MeetingExtraction | null> {
        throw new Error('Not implemented yet');
    }
}
