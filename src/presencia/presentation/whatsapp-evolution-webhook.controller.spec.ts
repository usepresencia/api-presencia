import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { WhatsappEvolutionWebhookController } from './whatsapp-evolution-webhook.controller';
import { WhatsAppEvolutionActivationService } from '../application/whatsapp-evolution-activation.service';

describe('WhatsappEvolutionWebhookController', () => {
    let controller: WhatsappEvolutionWebhookController;
    let evolutionActivation: { handleWebhookEvent: ReturnType<typeof vi.fn> };
    let config: ConfigService;

    beforeEach(() => {
        evolutionActivation = { handleWebhookEvent: vi.fn().mockResolvedValue(undefined) };
        config = {
            get: (key: string) => ({ EVOLUTION_WEBHOOK_SECRET: 'secret-token' })[key],
        } as unknown as ConfigService;
        controller = new WhatsappEvolutionWebhookController(
            evolutionActivation as unknown as WhatsAppEvolutionActivationService,
            config,
        );
    });

    it('repassa o payload pro service quando o token bate', async () => {
        const payload = { event: 'connection.update', instance: 'omni-x', data: { state: 'open' } };
        await controller.handleWebhook(payload, 'secret-token');
        expect(evolutionActivation.handleWebhookEvent).toHaveBeenCalledWith({
            instance: 'omni-x',
            data: { state: 'open' },
        });
    });

    it('lança UnauthorizedException quando o token não bate', async () => {
        const payload = { event: 'connection.update', instance: 'omni-x', data: { state: 'open' } };
        await expect(controller.handleWebhook(payload, 'token-errado')).rejects.toThrow(
            UnauthorizedException,
        );
        expect(evolutionActivation.handleWebhookEvent).not.toHaveBeenCalled();
    });

    it('lança UnauthorizedException quando o token vem ausente', async () => {
        const payload = { event: 'connection.update', instance: 'omni-x', data: { state: 'open' } };
        await expect(
            controller.handleWebhook(payload, undefined as unknown as string),
        ).rejects.toThrow(UnauthorizedException);
    });

    it('não lança mesmo se o payload vier incompleto (token válido)', async () => {
        await expect(
            controller.handleWebhook(
                { event: 'connection.update' } as unknown as Record<string, unknown>,
                'secret-token',
            ),
        ).resolves.toBeUndefined();
        expect(evolutionActivation.handleWebhookEvent).not.toHaveBeenCalled();
    });
});
