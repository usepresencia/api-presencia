import { describe, it, expect, vi, beforeEach } from 'vitest';

// Minimal stubs — will be replaced with real imports once controller exists
const mockFetchNewMessages = vi.fn();
const mockExtract = vi.fn();
const mockSync = vi.fn();

function makePrisma(connection: object | null) {
    return {
        emailIntegrationConnection: {
            findFirst: vi.fn().mockResolvedValue(connection),
        },
    };
}

// Inline controller under test (import will work once file exists)
async function runController(
    controller: { handle: (body: unknown) => Promise<void> },
    body: unknown,
) {
    return controller.handle(body);
}

describe('GmailEmailWebhookController', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('retorna sem processar quando body não tem message.data', async () => {
        const { GmailEmailWebhookController } = await import('./gmail-email-webhook.controller');
        const prisma = makePrisma(null);
        const gmailService = { fetchNewMessages: mockFetchNewMessages } as any;
        const extractor = { extract: mockExtract } as any;
        const syncService = { sync: mockSync } as any;
        const controller = new GmailEmailWebhookController(
            prisma as any,
            gmailService,
            extractor,
            syncService,
        );

        await controller.handle({});
        expect(mockFetchNewMessages).not.toHaveBeenCalled();
    });

    it('retorna sem processar quando conexão não existe', async () => {
        const { GmailEmailWebhookController } = await import('./gmail-email-webhook.controller');
        const prisma = makePrisma(null);
        const gmailService = { fetchNewMessages: mockFetchNewMessages } as any;
        const extractor = { extract: mockExtract } as any;
        const syncService = { sync: mockSync } as any;
        const controller = new GmailEmailWebhookController(
            prisma as any,
            gmailService,
            extractor,
            syncService,
        );

        const data = Buffer.from(
            JSON.stringify({ emailAddress: 'test@example.com', historyId: '123' }),
        ).toString('base64');
        await controller.handle({ message: { data } });
        expect(mockFetchNewMessages).not.toHaveBeenCalled();
    });

    it('processa mensagens quando conexão existe e há e-mails novos', async () => {
        const { GmailEmailWebhookController } = await import('./gmail-email-webhook.controller');
        const conn = {
            id: 'conn1',
            tenantId: 't1',
            professionalProfileId: 'prof1',
            provider: 'gmail',
        };
        const prisma = makePrisma(conn);
        const emailContent = {
            messageId: 'm1',
            subject: 'Meet invite',
            body: 'https://meet.google.com/abc',
            from: { name: 'A', email: 'a@b.com' },
        };
        mockFetchNewMessages.mockResolvedValue([emailContent]);
        mockExtract.mockResolvedValue({
            meetingUrl: 'https://meet.google.com/abc',
            start: '2026-07-10T15:00:00-03:00',
            end: '2026-07-10T16:00:00-03:00',
            subject: 'Meet',
            action: 'created',
            sender: { name: 'A', email: 'a@b.com' },
        });
        const gmailService = { fetchNewMessages: mockFetchNewMessages } as any;
        const extractor = { extract: mockExtract } as any;
        const syncService = { sync: mockSync } as any;
        const controller = new GmailEmailWebhookController(
            prisma as any,
            gmailService,
            extractor,
            syncService,
        );

        const data = Buffer.from(
            JSON.stringify({ emailAddress: 'test@example.com', historyId: '123' }),
        ).toString('base64');
        await controller.handle({ message: { data } });
        // Verify tenant-isolated lookup: must filter by gmailEmailAddress
        expect(prisma.emailIntegrationConnection.findFirst).toHaveBeenCalledWith({
            where: { provider: 'gmail', gmailEmailAddress: 'test@example.com' },
        });
        expect(mockFetchNewMessages).toHaveBeenCalledWith(conn);
        expect(mockExtract).toHaveBeenCalledWith(emailContent);
        expect(mockSync).toHaveBeenCalled();
    });

    it('não chama sync quando extract retorna null', async () => {
        const { GmailEmailWebhookController } = await import('./gmail-email-webhook.controller');
        const conn = {
            id: 'conn1',
            tenantId: 't1',
            professionalProfileId: 'prof1',
            provider: 'gmail',
        };
        const prisma = makePrisma(conn);
        const emailContent = {
            messageId: 'm1',
            subject: 'Oi',
            body: 'Tudo bem?',
            from: { name: 'A', email: 'a@b.com' },
        };
        mockFetchNewMessages.mockResolvedValue([emailContent]);
        mockExtract.mockResolvedValue(null);
        const gmailService = { fetchNewMessages: mockFetchNewMessages } as any;
        const extractor = { extract: mockExtract } as any;
        const syncService = { sync: mockSync } as any;
        const controller = new GmailEmailWebhookController(
            prisma as any,
            gmailService,
            extractor,
            syncService,
        );

        const data = Buffer.from(JSON.stringify({ emailAddress: 'test@example.com' })).toString(
            'base64',
        );
        await controller.handle({ message: { data } });
        expect(mockSync).not.toHaveBeenCalled();
    });
});
