import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';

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

const SYSTEM_PROMPT = `Você é um extrator de reuniões em e-mails. Analise o assunto e corpo do e-mail.

Retorne um JSON no formato abaixo SE E SOMENTE SE o e-mail contiver um link explícito de reunião (Google Meet, Microsoft Teams, Zoom):

{
  "meetingUrl": "https://meet.google.com/xxx",
  "start": "2026-07-10T15:00:00-03:00",
  "end": "2026-07-10T16:00:00-03:00",
  "subject": "Nome da reunião",
  "action": "created",
  "sender": { "name": "Nome", "email": "email@exemplo.com" }
}

Regras:
- "action": "created" para novos convites, "updated" para reagendamentos, "cancelled" para cancelamentos
- "end": se não informado, adicione 1 hora ao "start"
- Se não houver link de reunião ou não for possível extrair data/hora com confiança, retorne apenas: null
- Retorne apenas JSON válido, sem texto adicional`;

type AnthropicFactory = (opts: { apiKey: string }) => Anthropic;

@Injectable()
export class EmailMeetingExtractorService {
    private readonly logger = new Logger(EmailMeetingExtractorService.name);
    private client: Anthropic | null = null;

    constructor(private readonly config: ConfigService) {}

    private getClient(): Anthropic {
        if (!this.client) {
            const apiKey = this.config.get<string>('ANTHROPIC_API_KEY');
            if (!apiKey) throw new Error('ANTHROPIC_API_KEY não configurada');
            // Cast allows test mocks that implement Anthropic as a plain factory function
            this.client = (Anthropic as unknown as AnthropicFactory)({ apiKey });
        }
        return this.client;
    }

    async extract(email: EmailContent): Promise<MeetingExtraction | null> {
        try {
            const model = this.config.get<string>('ANTHROPIC_MODEL') ?? 'claude-haiku-4-5-20251001';
            const response = await this.getClient().messages.create({
                model,
                max_tokens: 512,
                system: SYSTEM_PROMPT,
                messages: [
                    {
                        role: 'user',
                        content: `De: ${email.from.name} <${email.from.email}>\nAssunto: ${email.subject}\n\n${email.body.slice(0, 4000)}`,
                    },
                ],
            });

            const firstContent = response.content[0];
            const text = firstContent?.type === 'text' ? firstContent.text.trim() : '';
            if (!text || text === 'null') return null;

            const parsed = JSON.parse(text) as MeetingExtraction;
            if (!parsed?.meetingUrl || !parsed?.start) return null;

            const startDate = new Date(parsed.start);
            if (Number.isNaN(startDate.getTime())) return null;

            if (!parsed.end || Number.isNaN(new Date(parsed.end).getTime())) {
                parsed.end = new Date(startDate.getTime() + 60 * 60 * 1000).toISOString();
            }

            return parsed;
        } catch (err) {
            this.logger.warn('[EmailMeetingExtractorService] Falha na extração', err);
            return null;
        }
    }
}
