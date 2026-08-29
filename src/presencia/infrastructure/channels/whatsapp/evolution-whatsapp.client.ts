import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type EvolutionConnectionState = 'connecting' | 'open' | 'close';

/**
 * Wrapper fino sobre a Evolution API (WhatsApp não-oficial via Baileys). Concentra
 * todas as chamadas HTTP do fluxo de conexão por QR Code. Não conhece Prisma nem
 * regra de negócio.
 * @module presencia/infrastructure/channels/whatsapp
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class EvolutionWhatsAppClient {
    private readonly logger = new Logger(EvolutionWhatsAppClient.name);

    constructor(private readonly config: ConfigService) {}

    private baseUrl(): string {
        return this.config.get<string>('EVOLUTION_API_URL') ?? '';
    }

    private headers(): Record<string, string> {
        return {
            'Content-Type': 'application/json',
            apikey: this.config.get<string>('EVOLUTION_API_KEY') ?? '',
        };
    }

    /** Cria a instância e devolve o QR Code inicial. Null em falha. */
    async createInstance(instanceName: string): Promise<{ qrCodeBase64: string } | null> {
        try {
            const res = await fetch(`${this.baseUrl()}/instance/create`, {
                method: 'POST',
                headers: this.headers(),
                body: JSON.stringify({
                    instanceName,
                    qrcode: true,
                    integration: 'WHATSAPP-BAILEYS',
                }),
            });
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[EvolutionWhatsAppClient] Falha ao criar instância ${instanceName}: ${res.status} ${body}`,
                );
                return null;
            }
            const json = (await res.json()) as { qrcode?: { base64?: string } };
            if (!json.qrcode?.base64) return null;
            return { qrCodeBase64: json.qrcode.base64 };
        } catch (err) {
            this.logger.error(
                `[EvolutionWhatsAppClient] Erro de rede ao criar instância ${instanceName}: ${String(err)}`,
            );
            return null;
        }
    }

    /** Configura o webhook de CONNECTION_UPDATE da instância. */
    async setWebhook(instanceName: string, webhookUrl: string): Promise<boolean> {
        try {
            const res = await fetch(`${this.baseUrl()}/webhook/set/${instanceName}`, {
                method: 'POST',
                headers: this.headers(),
                body: JSON.stringify({
                    webhook: { url: webhookUrl, enabled: true, events: ['CONNECTION_UPDATE'] },
                }),
            });
            if (!res.ok) {
                this.logger.error(
                    `[EvolutionWhatsAppClient] Falha ao configurar webhook de ${instanceName}: ${res.status}`,
                );
            }
            return res.ok;
        } catch (err) {
            this.logger.error(
                `[EvolutionWhatsAppClient] Erro de rede ao configurar webhook de ${instanceName}: ${String(err)}`,
            );
            return false;
        }
    }

    /** Consulta o estado atual da sessão. Null em falha. */
    async getConnectionState(instanceName: string): Promise<EvolutionConnectionState | null> {
        try {
            const res = await fetch(`${this.baseUrl()}/instance/connectionState/${instanceName}`, {
                headers: this.headers(),
            });
            if (!res.ok) return null;
            const json = (await res.json()) as { instance?: { state?: EvolutionConnectionState } };
            return json.instance?.state ?? null;
        } catch (err) {
            this.logger.error(
                `[EvolutionWhatsAppClient] Erro de rede ao consultar estado de ${instanceName}: ${String(err)}`,
            );
            return null;
        }
    }

    /** Número real (sem sufixo @s.whatsapp.net) uma vez que a sessão está aberta. Null em falha. */
    async fetchInstanceNumber(instanceName: string): Promise<string | null> {
        try {
            const res = await fetch(
                `${this.baseUrl()}/instance/fetchInstances?instanceName=${instanceName}`,
                { headers: this.headers() },
            );
            if (!res.ok) return null;
            const json = (await res.json()) as Array<{ number?: string }>;
            return json[0]?.number ?? null;
        } catch (err) {
            this.logger.error(
                `[EvolutionWhatsAppClient] Erro de rede ao buscar número de ${instanceName}: ${String(err)}`,
            );
            return null;
        }
    }

    /** Gera um novo QR Code para uma instância existente (o anterior expirou). Null em falha. */
    async regenerateQrCode(instanceName: string): Promise<{ qrCodeBase64: string } | null> {
        try {
            const res = await fetch(`${this.baseUrl()}/instance/connect/${instanceName}`, {
                headers: this.headers(),
            });
            if (!res.ok) return null;
            const json = (await res.json()) as { qrcode?: { base64?: string } };
            if (!json.qrcode?.base64) return null;
            return { qrCodeBase64: json.qrcode.base64 };
        } catch (err) {
            this.logger.error(
                `[EvolutionWhatsAppClient] Erro de rede ao regenerar QR de ${instanceName}: ${String(err)}`,
            );
            return null;
        }
    }

    /** Encerra a sessão sem remover a instância (permite reconectar depois). */
    async logout(instanceName: string): Promise<boolean> {
        try {
            const res = await fetch(`${this.baseUrl()}/instance/logout/${instanceName}`, {
                method: 'DELETE',
                headers: this.headers(),
            });
            return res.ok;
        } catch (err) {
            this.logger.error(
                `[EvolutionWhatsAppClient] Erro de rede ao fazer logout de ${instanceName}: ${String(err)}`,
            );
            return false;
        }
    }

    /** Remove a instância definitivamente. */
    async deleteInstance(instanceName: string): Promise<boolean> {
        try {
            const res = await fetch(`${this.baseUrl()}/instance/delete/${instanceName}`, {
                method: 'DELETE',
                headers: this.headers(),
            });
            return res.ok;
        } catch (err) {
            this.logger.error(
                `[EvolutionWhatsAppClient] Erro de rede ao remover instância ${instanceName}: ${String(err)}`,
            );
            return false;
        }
    }
}
