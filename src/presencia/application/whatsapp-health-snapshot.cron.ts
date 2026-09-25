/**
 * WhatsAppHealthSnapshotCronService
 *
 * Cron diário às 3h AM: grava 1 snapshot por conexão WhatsApp `connected`
 * (pra comparação de tendência em whatsapp-connections.service.ts#list) e
 * poda snapshots com mais de 30 dias. Mesmo padrão do StateCleanupCronService.
 *
 * @module presencia/application
 * @author Presencia <@presencia.com.br>
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { AGENDA_TIME_ZONE } from '@/shared/utils/agenda-clock';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

@Injectable()
export class WhatsAppHealthSnapshotCronService {
    private readonly logger = new Logger(WhatsAppHealthSnapshotCronService.name);

    constructor(
        private readonly prisma: PrismaService,
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
    ) {}

    @Cron(CronExpression.EVERY_DAY_AT_3AM, { timeZone: AGENDA_TIME_ZONE })
    async run(): Promise<void> {
        this.logger.log('[WHATSAPP_HEALTH_SNAPSHOT_CRON]: Starting daily snapshot');
        try {
            const connections = await this.connectionRepo.findAllConnected();
            await this.prisma.whatsAppHealthSnapshot.createMany({
                data: connections.map(c => ({
                    connectionId: c.id,
                    qualityRating: c.qualityRating,
                    messagingLimitTier: c.messagingLimitTier,
                    conversationsUsedToday: c.conversationsUsedToday,
                })),
            });
            this.logger.log(
                `[WHATSAPP_HEALTH_SNAPSHOT_CRON]: ${connections.length} snapshot(s) recorded`,
            );

            const cutoff = new Date(Date.now() - THIRTY_DAYS_MS);
            const { count } = await this.prisma.whatsAppHealthSnapshot.deleteMany({
                where: { capturedAt: { lt: cutoff } },
            });
            this.logger.log(`[WHATSAPP_HEALTH_SNAPSHOT_CRON]: ${count} old snapshot(s) pruned`);
        } catch (error) {
            this.logger.error(
                `[WHATSAPP_HEALTH_SNAPSHOT_CRON]: Failed - ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }
}
