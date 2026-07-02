import { Injectable, Logger, Inject } from '@nestjs/common';
import { CALENDAR_BLOCK_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { ICalendarBlockRepository } from '@/shared/model/repositories/calendar-block.repository.interface';
import type { IMessageRepository } from '@/presencia/domain/message.repository.interface';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DomainEventEmitterService } from '@/presencia/application/events/domain-event-emitter.service';
import type { MeetingExtraction } from './email-meeting-extractor.service';

function formatDate(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'America/Sao_Paulo',
    });
}

function formatTime(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'America/Sao_Paulo',
    });
}

@Injectable()
export class EmailMeetingSyncService {
    private readonly logger = new Logger(EmailMeetingSyncService.name);

    constructor(
        @Inject(CALENDAR_BLOCK_REPOSITORY)
        private readonly blockRepo: ICalendarBlockRepository,
        @Inject('IMessageRepository')
        private readonly messageRepo: IMessageRepository,
        private readonly prisma: PrismaService,
        private readonly domainEvents: DomainEventEmitterService,
    ) {}

    async sync(
        extraction: MeetingExtraction,
        professionalProfileId: string,
        tenantId: string,
        provider: 'gmail-email' | 'outlook-email' = 'gmail-email',
    ): Promise<void> {
        const conv = await this.prisma.conversation.findFirst({
            where: { tenantId, professionalProfileId, mode: 'internal' },
            select: { id: true },
        });

        const start = new Date(extraction.start);
        const end = new Date(extraction.end);
        const dateLabel = formatDate(extraction.start);
        const timeLabel = formatTime(extraction.start);

        if (extraction.action === 'cancelled') {
            await this.prisma.calendarBlock.deleteMany({
                where: {
                    tenantId,
                    professionalProfileId,
                    externalEventId: extraction.meetingUrl,
                },
            });
            await this.notify(
                conv?.id,
                `A call com ${extraction.sender.name} marcada para ${dateLabel} às ${timeLabel} foi cancelada. Removi o bloqueio da agenda.`,
                tenantId,
            );
            return;
        }

        const [blocksInRange, appointments] = await Promise.all([
            this.blockRepo.listBlocksInRange(tenantId, professionalProfileId, start, end),
            this.prisma.appointment.findMany({
                where: {
                    tenantId,
                    professionalProfileId,
                    dateTime: { gte: start, lte: end },
                    status: { in: ['pending', 'confirmed'] },
                },
                select: { id: true },
            }),
        ]);

        // O bloco criado por ESTA MESMA reunião numa sincronização anterior não é
        // um conflito — é o próprio evento sendo reprocessado (idempotência).
        const ownPriorBlock = blocksInRange.find(b => b.externalEventId === extraction.meetingUrl);
        if (
            ownPriorBlock &&
            ownPriorBlock.start.getTime() === start.getTime() &&
            ownPriorBlock.end.getTime() === end.getTime()
        ) {
            return;
        }

        const conflictingBlocks = blocksInRange.filter(
            b => b.externalEventId !== extraction.meetingUrl,
        );
        const hasConflict = conflictingBlocks.length > 0 || appointments.length > 0;

        if (hasConflict) {
            await this.notify(
                conv?.id,
                `${extraction.sender.name} tentou agendar uma call ${dateLabel} às ${timeLabel}, mas você já tem compromisso nesse horário. Você precisa entrar em contato com ${extraction.sender.email} para remarcar.`,
                tenantId,
            );
            return;
        }

        await this.blockRepo.upsertBlock({
            tenantId,
            professionalProfileId,
            source: provider,
            externalEventId: extraction.meetingUrl,
            calendarId: provider,
            start,
            end,
        });

        // O verbo depende do que JÁ sabíamos sobre esta reunião (bloco próprio anterior
        // com horário diferente), não do "action" auto-reportado pela LLM — assim o texto
        // fica correto mesmo quando a extração classifica incorretamente created/updated.
        const verb = ownPriorBlock ? 'reagendada para' : 'para';
        await this.notify(
            conv?.id,
            `Identifiquei uma call com ${extraction.sender.name} ${verb} ${dateLabel} às ${timeLabel} sobre ${extraction.subject}. Bloqueei o horário na agenda.`,
            tenantId,
        );
    }

    private async notify(
        conversationId: string | undefined,
        text: string,
        tenantId: string,
    ): Promise<void> {
        if (!conversationId) return;
        try {
            await this.messageRepo.create(conversationId, {
                sender: 'presencia',
                channel: 'whatsapp',
                contentText: text,
            });
            this.domainEvents.emit({
                type: 'MESSAGE_OUTBOUND_AI',
                tenantId,
                conversationId,
                occurredAt: new Date(),
                payload: { intent: 'other', contentLength: text.length },
                source: 'PRESENCIA',
            });
        } catch (err) {
            this.logger.error('[EmailMeetingSyncService] Falha ao notificar Secretária', err);
        }
    }
}
