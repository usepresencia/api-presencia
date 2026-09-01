import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { WhatsappEvolutionWebhookController } from './whatsapp-evolution-webhook.controller';
import { WhatsAppEvolutionActivationService } from '../application/whatsapp-evolution-activation.service';
import type { EvolutionWhatsAppTransport } from '../infrastructure/channels/whatsapp/evolution-whatsapp.transport';
import type { WhatsAppInboundMessageService } from '../application/whatsapp-inbound-message.service';

describe('WhatsappEvolutionWebhookController', () => {
    let controller: WhatsappEvolutionWebhookController;
    let evolutionActivation: { handleWebhookEvent: ReturnType<typeof vi.fn> };
    let evolutionTransport: { parseIncoming: ReturnType<typeof vi.fn> };
    let inboundMessageService: { ingest: ReturnType<typeof vi.fn> };
    let config: ConfigService;

    beforeEach(() => {
        evolutionActivation = { handleWebhookEvent: vi.fn().mockResolvedValue(undefined) };
        evolutionTransport = { parseIncoming: vi.fn() };
        inboundMessageService = { ingest: vi.fn().mockResolvedValue(undefined) };
        config = {
            get: (key: string) => ({ EVOLUTION_WEBHOOK_SECRET: 'secret-token' })[key],
        } as unknown as ConfigService;
        controller = new WhatsappEvolutionWebhookController(
            evolutionActivation as unknown as WhatsAppEvolutionActivationService,
            config,
            evolutionTransport as unknown as EvolutionWhatsAppTransport,
            inboundMessageService as unknown as WhatsAppInboundMessageService,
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

    it('repassa evento de mensagem pro inboundMessageService quando parseIncoming normaliza', async () => {
        const normalized = { tenantId: 't1', connectionId: 'conn_1' };
        evolutionTransport.parseIncoming.mockResolvedValueOnce(normalized);
        const payload = { event: 'messages.upsert', instance: 'omni-x', data: {} };
        await controller.handleWebhook(payload, 'secret-token');
        expect(inboundMessageService.ingest).toHaveBeenCalledWith(normalized);
        expect(evolutionActivation.handleWebhookEvent).not.toHaveBeenCalled();
    });

    it('não chama ingest quando parseIncoming devolve null', async () => {
        evolutionTransport.parseIncoming.mockResolvedValueOnce(null);
        const payload = { event: 'messages.upsert', instance: 'omni-x', data: {} };
        await controller.handleWebhook(payload, 'secret-token');
        expect(inboundMessageService.ingest).not.toHaveBeenCalled();
    });

    it('não propaga erro do ingest — retorna 200 pra não disparar o retry da Evolution', async () => {
        evolutionTransport.parseIncoming.mockResolvedValueOnce({ tenantId: 't1' });
        inboundMessageService.ingest.mockRejectedValueOnce(new Error('DB fora do ar'));
        const payload = { event: 'messages.upsert', instance: 'omni-x', data: {} };

        await expect(controller.handleWebhook(payload, 'secret-token')).resolves.toBeUndefined();
    });

    it('não propaga erro do handleWebhookEvent de conexão', async () => {
        evolutionActivation.handleWebhookEvent.mockRejectedValueOnce(new Error('boom'));
        const payload = { event: 'connection.update', instance: 'omni-x', data: { state: 'open' } };

        await expect(controller.handleWebhook(payload, 'secret-token')).resolves.toBeUndefined();
    });

    it('ainda lança UnauthorizedException com token inválido (erro de auth não é engolido)', async () => {
        await expect(
            controller.handleWebhook({ event: 'messages.upsert' }, 'errado'),
        ).rejects.toThrow(UnauthorizedException);
    });
});
