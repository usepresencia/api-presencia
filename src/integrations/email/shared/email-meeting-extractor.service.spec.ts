import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockMessagesCreate = vi.fn();

vi.mock('@anthropic-ai/sdk', () => ({
    default: vi.fn().mockImplementation(() => ({
        messages: { create: mockMessagesCreate },
    })),
}));

beforeEach(() => {
    vi.clearAllMocks();
});

async function makeService() {
    vi.resetModules();
    const { EmailMeetingExtractorService } = await import('./email-meeting-extractor.service');
    const config = {
        get: vi.fn((key: string) => {
            if (key === 'ANTHROPIC_API_KEY') return 'test-key';
            if (key === 'ANTHROPIC_MODEL') return 'claude-haiku-4-5-20251001';
            return undefined;
        }),
    };
    return new EmailMeetingExtractorService(config as any);
}

describe('EmailMeetingExtractorService', () => {
    it('retorna null quando LLM retorna null', async () => {
        mockMessagesCreate.mockResolvedValue({
            content: [{ type: 'text', text: 'null' }],
        });
        const service = await makeService();
        const result = await service.extract({
            messageId: 'm1',
            subject: 'Oi',
            body: 'Tudo bem?',
            from: { name: 'Alguém', email: 'a@b.com' },
        });
        expect(result).toBeNull();
    });

    it('retorna MeetingExtraction quando LLM detecta link de reunião', async () => {
        const extraction = {
            meetingUrl: 'https://meet.google.com/abc-def-ghi',
            start: '2026-07-10T15:00:00-03:00',
            end: '2026-07-10T16:00:00-03:00',
            subject: 'Alinhamento Q3',
            action: 'created',
            sender: { name: 'Rafael Mendes', email: 'rafael@biopark.com.br' },
        };
        mockMessagesCreate.mockResolvedValue({
            content: [{ type: 'text', text: JSON.stringify(extraction) }],
        });
        const service = await makeService();
        const result = await service.extract({
            messageId: 'm2',
            subject: 'Invite: Alinhamento Q3',
            body: 'Join: https://meet.google.com/abc-def-ghi',
            from: { name: 'Rafael Mendes', email: 'rafael@biopark.com.br' },
        });
        expect(result).not.toBeNull();
        expect(result?.meetingUrl).toBe('https://meet.google.com/abc-def-ghi');
        expect(result?.action).toBe('created');
    });

    it('retorna null quando JSON do LLM é inválido', async () => {
        mockMessagesCreate.mockResolvedValue({
            content: [{ type: 'text', text: 'não é json válido' }],
        });
        const service = await makeService();
        const result = await service.extract({
            messageId: 'm3',
            subject: 'Algo',
            body: 'Corpo',
            from: { name: 'A', email: 'a@b.com' },
        });
        expect(result).toBeNull();
    });

    it('retorna null quando extraction não tem meetingUrl', async () => {
        mockMessagesCreate.mockResolvedValue({
            content: [
                { type: 'text', text: JSON.stringify({ subject: 'Teste', action: 'created' }) },
            ],
        });
        const service = await makeService();
        const result = await service.extract({
            messageId: 'm4',
            subject: 'Teste',
            body: 'Sem link',
            from: { name: 'B', email: 'b@c.com' },
        });
        expect(result).toBeNull();
    });

    it('retorna null quando SDK lança exceção', async () => {
        mockMessagesCreate.mockRejectedValue(new Error('API error'));
        const service = await makeService();
        const result = await service.extract({
            messageId: 'm5',
            subject: 'Erro',
            body: 'Corpo',
            from: { name: 'C', email: 'c@d.com' },
        });
        expect(result).toBeNull();
    });

    it('preenche end = start + 1h quando o LLM omite o campo end', async () => {
        mockMessagesCreate.mockResolvedValue({
            content: [
                {
                    type: 'text',
                    text: JSON.stringify({
                        meetingUrl: 'https://meet.google.com/xyz',
                        start: '2026-07-10T15:00:00-03:00',
                        subject: 'Sem end',
                        action: 'created',
                        sender: { name: 'D', email: 'd@e.com' },
                    }),
                },
            ],
        });
        const service = await makeService();
        const result = await service.extract({
            messageId: 'm6',
            subject: 'Sem end',
            body: 'Corpo',
            from: { name: 'D', email: 'd@e.com' },
        });
        expect(result).not.toBeNull();
        expect(new Date(result!.end).getTime()).not.toBeNaN();
        expect(new Date(result!.end).getTime()).toBe(
            new Date('2026-07-10T15:00:00-03:00').getTime() + 60 * 60 * 1000,
        );
    });

    it('retorna null quando start é uma data inválida', async () => {
        mockMessagesCreate.mockResolvedValue({
            content: [
                {
                    type: 'text',
                    text: JSON.stringify({
                        meetingUrl: 'https://meet.google.com/xyz',
                        start: 'não é uma data',
                        subject: 'Data inválida',
                        action: 'created',
                        sender: { name: 'E', email: 'e@f.com' },
                    }),
                },
            ],
        });
        const service = await makeService();
        const result = await service.extract({
            messageId: 'm7',
            subject: 'Data inválida',
            body: 'Corpo',
            from: { name: 'E', email: 'e@f.com' },
        });
        expect(result).toBeNull();
    });
});
