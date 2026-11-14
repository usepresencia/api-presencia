import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface KontalCompanyRequest {
    /** Chave de idempotência do cadastro: o mesmo evento não cria nada duas vezes. */
    eventId: string;
    name: string;
    cnpj: string;
    ownerEmail: string;
    ownerName: string;
    phone?: string;
}

const TIMEOUT_MS = 20_000;

/** Pede ao Kontal que crie a empresa de um cliente do plano Kontal, com o dono como `OWNER`. */
@Injectable()
export class KontalProvisioningClient {
    constructor(
        private readonly config: ConfigService,
        private readonly fetcher: typeof fetch = fetch,
    ) {}

    /**
     * @throws Error se o Kontal não está configurado, recusa o pedido ou não responde
     */
    async provisionCompany(input: KontalCompanyRequest): Promise<{ companyId: string }> {
        const baseUrl = this.config.get<string>('KONTAL_API_URL');
        const key = this.config.get<string>('KONTAL_PROVISIONING_KEY');
        if (!baseUrl || !key) throw new Error('Provisionamento do Kontal não configurado.');
        const response = await this.fetcher(
            `${baseUrl.replace(/\/$/, '')}/provisioning/companies`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Service-Key': key },
                body: JSON.stringify(input),
                signal: AbortSignal.timeout(TIMEOUT_MS),
            },
        );
        const data = (await response.json().catch(() => ({}))) as {
            companyId?: string;
            message?: string;
        };
        if (!response.ok)
            throw new Error(`Kontal recusou o cadastro: ${data.message ?? response.status}`);
        if (!data.companyId) throw new Error('Resposta inesperada do Kontal.');
        return { companyId: data.companyId };
    }
}
