import { Injectable, Logger } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { WhatsAppConnectionStatus } from '@prisma/client';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';

@Injectable()
export class FacebookComplianceService {
    private readonly logger = new Logger(FacebookComplianceService.name);

    constructor(
        private readonly prisma: PrismaService,
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
    ) {}

    /**
     * Processa solicitação de exclusão de dados (GDPR/LGPD).
     *
     * Escopo: APENAS dados de conexão WhatsApp (WhatsAppConnection).
     * Dados do usuário (perfil, agendamentos, mensagens) NÃO são afetados.
     *
     * Fluxo:
     * 1. Remove as conexões WhatsApp vinculadas ao facebookUserId
     * 2. Registra a solicitação no banco com status "completed"
     * 3. Retorna o confirmation_code para o endpoint de status
     */
    async processDataDeletion(facebookUserId: string): Promise<string> {
        const confirmationCode = `del_${facebookUserId}_${Date.now()}`;

        const connections = await this.connectionRepo.findByFacebookUserId(facebookUserId);
        for (const conn of connections) {
            await this.connectionRepo.delete(conn.id);
        }

        await this.prisma.facebookDataDeletionRequest.create({
            data: {
                facebookUserId,
                confirmationCode,
                status: 'completed',
                completedAt: new Date(),
            },
        });

        this.logger.log(
            `[FacebookComplianceService] Deleção concluída: ${confirmationCode} (${connections.length} conexões removidas)`,
        );

        return confirmationCode;
    }

    /**
     * Processa desautorização do app pelo usuário.
     *
     * Escopo: APENAS dados de conexão WhatsApp (WhatsAppConnection).
     * Marca como disconnected — o tenant pode reconectar posteriormente.
     */
    async processDeauthorize(facebookUserId: string): Promise<void> {
        const connections = await this.connectionRepo.findByFacebookUserId(facebookUserId);
        for (const conn of connections) {
            await this.connectionRepo.updateStatus(conn.id, {
                status: WhatsAppConnectionStatus.disconnected,
            });
        }
        this.logger.log(
            `[FacebookComplianceService] Desautorização processada: ${connections.length} conexões desconectadas para user_id=${facebookUserId}`,
        );
    }

    /**
     * Consulta o status de uma solicitação de exclusão pelo confirmation_code.
     * Retorna null se o código não for encontrado.
     */
    async getDeletionStatus(
        confirmationCode: string,
    ): Promise<{ status: string; code: string } | null> {
        const record = await this.prisma.facebookDataDeletionRequest.findUnique({
            where: { confirmationCode },
        });
        if (!record) return null;
        return { status: record.status, code: record.confirmationCode };
    }
}
