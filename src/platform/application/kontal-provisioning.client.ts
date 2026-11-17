import { Inject, Injectable, Optional } from '@nestjs/common';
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

/** Papéis que o Kontal concede a um usuário na empresa. */
export const KONTAL_ROLES = ['OWNER', 'OPERATIONAL', 'ACCOUNTANT'] as const;
export type KontalRole = (typeof KONTAL_ROLES)[number];

export interface KontalAccessRequest {
    /** Chave de idempotência do acesso. */
    eventId: string;
    email: string;
    name?: string;
    companyId: string;
    role: KontalRole;
}

const TIMEOUT_MS = 20_000;

/** Token opcional para trocar o `fetch` (testes); sem ele, usa o `fetch` global. */
export const KONTAL_FETCH = Symbol('KONTAL_FETCH');

/** Pede ao Kontal que crie a empresa de um cliente do plano Kontal e dê acesso aos usuários dela. */
@Injectable()
export class KontalProvisioningClient {
    private readonly fetcher: typeof fetch;

    constructor(
        private readonly config: ConfigService,
        @Optional() @Inject(KONTAL_FETCH) fetcher?: typeof fetch,
    ) {
        this.fetcher = fetcher ?? fetch;
    }

    /**
     * @throws Error se o Kontal não está configurado, recusa o pedido ou não responde
     */
    async provisionCompany(input: KontalCompanyRequest): Promise<{ companyId: string }> {
        const data = await this.post<{ companyId?: string }>('companies', input, 'o cadastro');
        if (!data.companyId) throw new Error('Resposta inesperada do Kontal.');
        return { companyId: data.companyId };
    }

    /**
     * Dá ao usuário o acesso à empresa no Kontal, com o papel informado.
     * @throws Error se o Kontal não está configurado, recusa o pedido ou não responde
     */
    async grantAccess(input: KontalAccessRequest): Promise<void> {
        await this.post('access', input, 'o acesso');
    }

    private async post<T>(path: string, body: unknown, subject: string): Promise<T> {
        const baseUrl = this.config.get<string>('KONTAL_API_URL');
        const key = this.config.get<string>('KONTAL_PROVISIONING_KEY');
        if (!baseUrl || !key) throw new Error('Provisionamento do Kontal não configurado.');
        const response = await this.fetcher(`${baseUrl.replace(/\/$/, '')}/provisioning/${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Service-Key': key },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const data = (await response.json().catch(() => ({}))) as T & { message?: string };
        if (!response.ok)
            throw new Error(`Kontal recusou ${subject}: ${data.message ?? response.status}`);
        return data;
    }
}
