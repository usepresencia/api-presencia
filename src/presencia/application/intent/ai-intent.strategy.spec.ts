import { AIIntentStrategy } from './ai-intent.strategy';

describe('AIIntentStrategy', () => {
    function makeStrategy(reply = 'booking') {
        const aiProvider = { chat: vi.fn().mockResolvedValue({ content: reply }) };
        return { strategy: new AIIntentStrategy(aiProvider as never), aiProvider };
    }

    it('com fluxo BOOKING ativo, orienta que mudar dia ou período é booking, não reschedule', async () => {
        const { strategy, aiProvider } = makeStrategy();
        await strategy.detect({
            conversationId: 'c1',
            lastUserMessage: 'Na verdade preciso que seja a tarde...',
            pendingFlow: 'BOOKING',
        });
        const system = aiProvider.chat.mock.calls[0][0].messages[0].content as string;
        expect(system).toContain('ACTIVE FLOW: BOOKING');
        expect(system).toContain(
            'changing the day, time or period of the appointment being booked is "booking", not "reschedule"',
        );
    });

    it('sem fluxo BOOKING, não inclui a regra', async () => {
        const { strategy, aiProvider } = makeStrategy();
        await strategy.detect({
            conversationId: 'c1',
            lastUserMessage: 'quero mudar meu horário',
            pendingFlow: null,
        });
        const system = aiProvider.chat.mock.calls[0][0].messages[0].content as string;
        expect(system).not.toContain('appointment being booked');
    });

    it('confirmação curta com fluxo ativo continua determinística', async () => {
        const { strategy, aiProvider } = makeStrategy();
        await expect(
            strategy.detect({
                conversationId: 'c1',
                lastUserMessage: 'pode ser',
                pendingFlow: 'BOOKING',
            }),
        ).resolves.toBe('confirmation');
        expect(aiProvider.chat).not.toHaveBeenCalled();
    });
});
