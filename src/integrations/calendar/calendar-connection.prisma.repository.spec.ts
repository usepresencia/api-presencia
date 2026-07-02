import { describe, it, expect, vi } from 'vitest';
import { CalendarConnectionPrismaRepository } from './calendar-connection.prisma.repository';

function makeRepo(findManyResult: unknown[]) {
    const findMany = vi.fn().mockResolvedValue(findManyResult);
    const prisma = { calendarConnection: { findMany } } as any;
    const repo = new CalendarConnectionPrismaRepository(prisma);
    return { repo, findMany };
}

const outlookRow = {
    id: 'conn-outlook',
    tenantId: 'tenant1',
    professionalProfileId: 'prof1',
    provider: 'outlook',
    refreshToken: 'r',
    accessToken: 'a',
    accessTokenExpiresAt: new Date(),
    providerUserId: 'user@example.com',
    calendarId: null,
    watchChannelId: null,
    watchResourceId: null,
    watchSubscriptionId: 'sub-123',
    watchExpiration: new Date(Date.now() + 1000),
    createdAt: new Date(),
    updatedAt: new Date(),
};

describe('CalendarConnectionPrismaRepository.findAllWithExpiringWatch', () => {
    it('inclui conexões Outlook (watchSubscriptionId) na query, não apenas watchChannelId do Google', async () => {
        const { repo, findMany } = makeRepo([outlookRow]);
        const before = new Date(Date.now() + 24 * 60 * 60 * 1000);

        const result = await repo.findAllWithExpiringWatch(before);

        expect(result).toHaveLength(1);
        expect(result[0].provider).toBe('outlook');

        const callArgs = findMany.mock.calls[0][0];
        // A query não deve exigir watchChannelId; deve aceitar watchSubscriptionId também.
        expect(callArgs.where).toMatchObject({
            watchExpiration: { lte: before },
            OR: expect.arrayContaining([
                { watchChannelId: { not: null } },
                { watchSubscriptionId: { not: null } },
            ]),
        });
    });
});
