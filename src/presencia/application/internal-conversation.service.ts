import { Injectable } from '@nestjs/common';
import { ConversationMode, type ProfessionalProfile } from '@prisma/client';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

@Injectable()
export class InternalConversationService {
    constructor(private readonly prisma: PrismaService) {}

    async findProfessionalByPhone(
        tenantId: string,
        phoneE164: string,
    ): Promise<ProfessionalProfile | null> {
        return this.prisma.professionalProfile.findFirst({
            where: { tenantId, phoneE164 },
        });
    }

    async upsertInternalConversation(
        tenantId: string,
        professionalProfileId: string,
        phoneIdentifier: string,
    ): Promise<{ id: string; mode: ConversationMode }> {
        const clientIdentifier = `internal:${phoneIdentifier}`;
        return this.prisma.conversation.upsert({
            where: {
                tenantId_clientIdentifier: { tenantId, clientIdentifier },
            },
            create: {
                tenantId,
                clientIdentifier,
                channel: 'whatsapp',
                mode: ConversationMode.internal,
                professionalProfileId,
                autoReplyEnabled: true,
                presenciaEnabled: true,
            },
            update: {},
            select: { id: true, mode: true },
        });
    }

    refusalMessage(): string {
        return 'Não tenho permissão para passar essa informação.';
    }
}
