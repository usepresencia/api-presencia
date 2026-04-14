import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type {
    ConversationState,
    IConversationStateRepository,
} from '../../domain/conversation-state.types';

type ConversationStateRow = {
    id: string;
    conversationId: string;
    tenantId: string;
    lastIntent: string | null;
    pendingFlow: string | null;
    pendingData: unknown;
    unknownStreak: number;
    createdAt: Date;
    updatedAt: Date;
};

@Injectable()
export class ConversationStatePrismaRepository implements IConversationStateRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findByConversationId(conversationId: string): Promise<ConversationState | null> {
        const row = await this.prisma.conversationState.findUnique({
            where: { conversationId },
        });
        if (!row) return null;
        return this.toDomain(row as ConversationStateRow);
    }

    async upsert(
        conversationId: string,
        tenantId: string,
        data: Partial<
            Pick<ConversationState, 'lastIntent' | 'pendingFlow' | 'pendingData' | 'unknownStreak'>
        >,
    ): Promise<ConversationState> {
        const row = await this.prisma.conversationState.upsert({
            where: { conversationId },
            create: {
                conversationId,
                tenantId,
                lastIntent: data.lastIntent ?? null,
                pendingFlow: data.pendingFlow ?? null,
                pendingData: data.pendingData ? (data.pendingData as object) : undefined,
                unknownStreak: data.unknownStreak ?? 0,
            },
            update: {
                ...(data.lastIntent !== undefined ? { lastIntent: data.lastIntent } : {}),
                ...(data.pendingFlow !== undefined ? { pendingFlow: data.pendingFlow } : {}),
                ...(data.pendingData !== undefined
                    ? { pendingData: data.pendingData as object }
                    : {}),
                ...(data.unknownStreak !== undefined ? { unknownStreak: data.unknownStreak } : {}),
            },
        });
        return this.toDomain(row as ConversationStateRow);
    }

    async deleteOlderThan(cutoffDate: Date, tenantId?: string): Promise<number> {
        const whereClause: any = { updatedAt: { lt: cutoffDate } };
        if (tenantId) {
            whereClause.tenantId = tenantId;
        }

        const result = await this.prisma.conversationState.deleteMany({
            where: whereClause,
        });

        return result.count;
    }

    private toDomain(row: ConversationStateRow): ConversationState {
        return {
            id: row.id,
            conversationId: row.conversationId,
            tenantId: row.tenantId,
            lastIntent: row.lastIntent,
            pendingFlow: row.pendingFlow as ConversationState['pendingFlow'],
            pendingData: (row.pendingData as Record<string, unknown>) ?? null,
            unknownStreak: row.unknownStreak,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
        };
    }
}
