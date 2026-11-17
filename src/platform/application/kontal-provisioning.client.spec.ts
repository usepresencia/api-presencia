import { KontalProvisioningClient } from './kontal-provisioning.client';

const body = {
    eventId: 'tenant:ws-1',
    name: 'Kontal Empresa',
    cnpj: '58.605.846/0001-35',
    ownerEmail: 'dono@exemplo.com',
    ownerName: 'Maria Dona',
};

function client(env: Record<string, string | undefined>, fetcher: typeof fetch) {
    const config = { get: (key: string) => env[key] };
    return new KontalProvisioningClient(config as never, fetcher);
}
const reply = (data: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(data), { status }));

describe('KontalProvisioningClient', () => {
    it('chama a rota de provisionamento do Kontal com a chave de serviço', async () => {
        const fetcher = vi.fn(() => reply({ companyId: 'c-1', companyStatus: 'created' }));
        const result = await client(
            {
                KONTAL_API_URL: 'https://kontal.test/api/v1/',
                KONTAL_PROVISIONING_KEY: 'chave-segura',
            },
            fetcher as never,
        ).provisionCompany(body);
        expect(result).toEqual({ companyId: 'c-1' });
        const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toBe('https://kontal.test/api/v1/provisioning/companies');
        expect(init.method).toBe('POST');
        expect((init.headers as Record<string, string>)['X-Service-Key']).toBe('chave-segura');
        expect(JSON.parse(String(init.body))).toEqual(body);
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('sem URL ou chave configuradas, recusa sem chamar o Kontal', async () => {
        const fetcher = vi.fn();
        await expect(
            client(
                { KONTAL_API_URL: 'https://kontal.test/api/v1' },
                fetcher as never,
            ).provisionCompany(body),
        ).rejects.toThrow(/não configurado/i);
        await expect(client({}, fetcher as never).provisionCompany(body)).rejects.toThrow();
        expect(fetcher).not.toHaveBeenCalled();
    });

    it('erro do Kontal vira falha sem vazar a chave', async () => {
        const fetcher = vi.fn(() => reply({ message: 'CNPJ inválido' }, 400));
        const failure = await client(
            {
                KONTAL_API_URL: 'https://kontal.test/api/v1',
                KONTAL_PROVISIONING_KEY: 'chave-segura',
            },
            fetcher as never,
        )
            .provisionCompany(body)
            .catch((error: Error) => error);
        expect((failure as Error).message).toContain('CNPJ inválido');
        expect((failure as Error).message).not.toContain('chave-segura');
    });

    it('resposta sem o id da empresa é tratada como falha', async () => {
        const fetcher = vi.fn(() => reply({ ok: true }));
        await expect(
            client(
                { KONTAL_API_URL: 'https://kontal.test/api/v1', KONTAL_PROVISIONING_KEY: 'k' },
                fetcher as never,
            ).provisionCompany(body),
        ).rejects.toThrow();
    });
});

describe('KontalProvisioningClient.grantAccess', () => {
    const grant = {
        eventId: 'member:t1:bia@x.com:OPERATIONAL',
        email: 'bia@x.com',
        name: 'Bia',
        companyId: 'kc-1',
        role: 'OPERATIONAL' as const,
    };

    it('chama a rota de acesso do Kontal com a chave de serviço', async () => {
        const fetcher = vi.fn(() => reply({ alreadyProcessed: false }));
        await client(
            {
                KONTAL_API_URL: 'https://kontal.test/api/v1',
                KONTAL_PROVISIONING_KEY: 'chave-segura',
            },
            fetcher as never,
        ).grantAccess(grant);
        const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toBe('https://kontal.test/api/v1/provisioning/access');
        expect((init.headers as Record<string, string>)['X-Service-Key']).toBe('chave-segura');
        expect(JSON.parse(String(init.body))).toEqual(grant);
    });

    it('recusa do Kontal vira falha, sem a chave', async () => {
        const fetcher = vi.fn(() => reply({ message: 'Empresa não encontrada' }, 404));
        const failure = await client(
            {
                KONTAL_API_URL: 'https://kontal.test/api/v1',
                KONTAL_PROVISIONING_KEY: 'chave-segura',
            },
            fetcher as never,
        )
            .grantAccess(grant)
            .catch((error: Error) => error);
        expect((failure as Error).message).toContain('Empresa não encontrada');
        expect((failure as Error).message).not.toContain('chave-segura');
    });
});
