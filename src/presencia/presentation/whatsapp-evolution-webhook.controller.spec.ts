import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WhatsappEvolutionWebhookController } from './whatsapp-evolution-webhook.controller';
import { WhatsAppEvolutionActivationService } from '../application/whatsapp-evolution-activation.service';

describe('WhatsappEvolutionWebhookController', () => {
    let controller: WhatsappEvolutionWebhookController;
    let evolutionActivation: { handleWebhookEvent: ReturnType<typeof vi.fn> };

    beforeEach(() => {
        evolutionActivation = { handleWebhookEvent: vi.fn().mockResolvedValue(undefined) };
        controller = new WhatsappEvolutionWebhookController(
            evolutionActivation as unknown as WhatsAppEvolutionActivationService,
        );
    });

    it('repassa o payload pro service e devolve 200 implícito', async () => {
        const payload = { event: 'connection.update', instance: 'omni-x', data: { state: 'open' } };
        await controller.handleWebhook(payload);
        expect(evolutionActivation.handleWebhookEvent).toHaveBeenCalledWith({
            instance: 'omni-x',
            data: { state: 'open' },
        });
    });

    it('não lança mesmo se o payload vier incompleto', async () => {
        await expect(
            controller.handleWebhook({
                event: 'connection.update',
            } as unknown as Record<string, unknown>),
        ).resolves.toBeUndefined();
        expect(evolutionActivation.handleWebhookEvent).not.toHaveBeenCalled();
    });
});
