import { Logger } from '@nestjs/common';
import { ErrorLogWriter, type ApiErrorLogInput } from './error-log.writer';

const add = vi.fn();
const entriesCollection = vi.fn(() => ({ add }));
const logDoc = vi.fn(() => ({ collection: entriesCollection }));
const logsCollection = vi.fn(() => ({ doc: logDoc }));

vi.mock('@/shared/infrastructure/auth/firebase.config', () => ({
    firebaseFirestore: () => ({ collection: logsCollection }),
}));

const input: ApiErrorLogInput = {
    correlationId: 'corr-12345678',
    message: 'connection refused',
    stack: 'Error: connection refused\n    at x',
    code: 'INTERNAL_ERROR',
    status: 500,
    method: 'POST',
    route: '/api/v1/platform/tenants/:id/members',
    path: '/api/v1/platform/tenants/t1/members',
    tenantId: 't1',
    userUid: 'fb-admin',
};

describe('ErrorLogWriter', () => {
    beforeEach(() => {
        add.mockReset().mockResolvedValue({ id: 'entry-1' });
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => vi.restoreAllMocks());

    it('grava em logs/{correlationId}/entries com slug e nome do cliente', async () => {
        const prisma = {
            tenant: {
                findUnique: vi.fn().mockResolvedValue({ slug: 'studio-x', name: 'Studio X' }),
            },
        };

        await new ErrorLogWriter(prisma as never).write(input);

        expect(logsCollection).toHaveBeenCalledWith('logs');
        expect(logDoc).toHaveBeenCalledWith('corr-12345678');
        expect(entriesCollection).toHaveBeenCalledWith('entries');
        expect(add).toHaveBeenCalledWith({
            level: 'error',
            source: 'api',
            module: 'api-presencia',
            message: 'connection refused',
            stack: 'Error: connection refused\n    at x',
            code: 'INTERNAL_ERROR',
            correlationId: 'corr-12345678',
            tenantId: 't1',
            tenantSlug: 'studio-x',
            tenantName: 'Studio X',
            userUid: 'fb-admin',
            context: {
                method: 'POST',
                route: '/api/v1/platform/tenants/:id/members',
                url: '/api/v1/platform/tenants/t1/members',
                status: 500,
            },
            timestamp: expect.any(String),
            savedAt: expect.any(String),
        });
    });

    it('sem tenant, grava sem os campos de cliente (nenhum campo undefined)', async () => {
        const prisma = { tenant: { findUnique: vi.fn() } };

        await new ErrorLogWriter(prisma as never).write({
            ...input,
            tenantId: undefined,
            userUid: undefined,
            stack: undefined,
        });

        const entry = add.mock.calls[0][0] as Record<string, unknown>;
        expect(prisma.tenant.findUnique).not.toHaveBeenCalled();
        expect(Object.values(entry)).not.toContain(undefined);
        expect(entry).not.toHaveProperty('tenantSlug');
        expect(entry).not.toHaveProperty('stack');
    });

    it('grava só com o id quando a busca do cliente falha', async () => {
        const prisma = { tenant: { findUnique: vi.fn().mockRejectedValue(new Error('db')) } };

        await new ErrorLogWriter(prisma as never).write(input);

        expect(add).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 't1' }));
        expect(add.mock.calls[0][0]).not.toHaveProperty('tenantSlug');
    });

    it('nunca lança quando o Firestore falha', async () => {
        add.mockRejectedValue(new Error('firestore down'));
        const prisma = { tenant: { findUnique: vi.fn().mockResolvedValue(null) } };

        await expect(new ErrorLogWriter(prisma as never).write(input)).resolves.toBeUndefined();
    });

    it('corta mensagem e stack gigantes', async () => {
        const prisma = { tenant: { findUnique: vi.fn().mockResolvedValue(null) } };

        await new ErrorLogWriter(prisma as never).write({
            ...input,
            message: 'm'.repeat(5000),
            stack: 's'.repeat(20000),
        });

        const entry = add.mock.calls[0][0] as { message: string; stack: string };
        expect(entry.message).toHaveLength(2000);
        expect(entry.stack).toHaveLength(8000);
    });
});
