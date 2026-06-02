/**
 * Endpoints de conformidade Meta/Facebook obrigatórios para apps com Embedded Signup.
 *
 * Documentação:
 * - Data Deletion: https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback/
 * - Deauthorize:  https://developers.facebook.com/docs/facebook-login/auth-vs-data/
 *
 * Ambos os endpoints recebem um `signed_request` da Meta no corpo (form-encoded).
 * O `signed_request` tem o formato: base64url(signature).base64url(payload)
 * A assinatura é HMAC-SHA256(payload_encoded, META_APP_SECRET).
 *
 * Segurança: Meta chama esses endpoints diretamente (server-to-server).
 * O `signed_request` + `timingSafeEqual` garantem que somente a Meta pode acionar esses callbacks.
 */
import {
    Controller,
    Post,
    Get,
    Query,
    Body,
    Logger,
    UnauthorizedException,
    BadRequestException,
    InternalServerErrorException,
    NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { FacebookComplianceService } from '../application/facebook-compliance.service';

interface MetaSignedRequestPayload {
    algorithm: string;
    issued_at: number;
    user_id: string;
}

interface DataDeletionResponse {
    url: string;
    confirmation_code: string;
}

@Controller('webhook/facebook')
export class FacebookMetaWebhookController {
    private readonly logger = new Logger(FacebookMetaWebhookController.name);

    constructor(
        private readonly config: ConfigService,
        private readonly complianceService: FacebookComplianceService,
    ) {}

    /**
     * POST /api/v1/webhook/facebook/data-deletion
     *
     * Recebido quando um usuário solicita exclusão dos seus dados via ferramentas
     * de privacidade do Facebook (GDPR/LGPD compliance).
     *
     * Escopo de deleção: apenas dados de conexão WhatsApp (WhatsAppConnection).
     *
     * Meta envia: Content-Type: application/x-www-form-urlencoded
     * Body: signed_request=<base64url_signature>.<base64url_payload>
     *
     * Resposta obrigatória: { url, confirmation_code }
     */
    @Post('data-deletion')
    async handleDataDeletion(@Body() body: Record<string, string>): Promise<DataDeletionResponse> {
        const appSecret = this.config.get<string>('META_APP_SECRET');
        if (!appSecret) {
            this.logger.error('[FacebookMetaWebhookController] META_APP_SECRET não configurado');
            throw new BadRequestException('Configuração inválida');
        }

        const payload = this.decodeAndVerifySignedRequest(body['signed_request'], appSecret);
        const { user_id } = payload;

        this.logger.log(
            `[FacebookMetaWebhookController] Solicitação de exclusão de dados recebida para user_id=${user_id}`,
        );

        const confirmationCode = await this.complianceService.processDataDeletion(user_id);

        const baseUrl = this.config.get<string>('APP_URL') ?? 'https://api.agendaflow.com.br';
        const statusUrl = `${baseUrl}/api/v1/webhook/facebook/deletion-status?code=${confirmationCode}`;

        return { url: statusUrl, confirmation_code: confirmationCode };
    }

    /**
     * POST /api/v1/webhook/facebook/deauthorize
     *
     * Recebido quando um usuário remove/desautoriza o app nas configurações do Facebook.
     * Marca as conexões WhatsApp do usuário como disconnected.
     *
     * Meta envia: Content-Type: application/x-www-form-urlencoded
     * Body: signed_request=<base64url_signature>.<base64url_payload>
     *
     * Resposta: HTTP 200 (sem body específico obrigatório).
     */
    @Post('deauthorize')
    async handleDeauthorize(@Body() body: Record<string, string>): Promise<void> {
        const appSecret = this.config.get<string>('META_APP_SECRET');
        if (!appSecret) {
            this.logger.error(
                '[FacebookMetaWebhookController] META_APP_SECRET não configurado — desautorização rejeitada',
            );
            throw new InternalServerErrorException('Webhook de desautorização mal configurado');
        }

        const payload = this.decodeAndVerifySignedRequest(body['signed_request'], appSecret);
        const { user_id } = payload;

        this.logger.log(
            `[FacebookMetaWebhookController] Desautorização recebida para user_id=${user_id}`,
        );

        await this.complianceService.processDeauthorize(user_id);
    }

    /**
     * GET /api/v1/webhook/facebook/deletion-status?code=del_<user_id>_<ts>
     *
     * URL de status retornada na resposta do data-deletion.
     * O usuário pode acessar para verificar o andamento da exclusão.
     */
    @Get('deletion-status')
    async getDeletionStatus(
        @Query('code') code: string,
    ): Promise<{ status: string; code: string }> {
        if (!code?.startsWith('del_')) {
            throw new BadRequestException('Código de exclusão inválido');
        }
        const result = await this.complianceService.getDeletionStatus(code);
        if (!result) {
            throw new NotFoundException('Solicitação não encontrada');
        }
        return result;
    }

    /**
     * Decodifica e verifica um signed_request da Meta.
     *
     * Formato: <base64url_signature>.<base64url_payload>
     * Verificação: HMAC-SHA256(payload_encoded, app_secret) deve ser igual à signature.
     * Usa comparação em tempo constante (timingSafeEqual) para prevenir timing attacks.
     */
    private decodeAndVerifySignedRequest(
        signedRequest: string,
        appSecret: string,
    ): MetaSignedRequestPayload {
        if (!signedRequest) {
            throw new UnauthorizedException('signed_request ausente');
        }

        const parts = signedRequest.split('.');
        if (parts.length !== 2) {
            throw new UnauthorizedException('signed_request inválido');
        }

        const [encodedSignature, encodedPayload] = parts;

        const signature = Buffer.from(encodedSignature, 'base64url');
        const expectedSignature = createHmac('sha256', appSecret).update(encodedPayload).digest();

        if (
            signature.length !== expectedSignature.length ||
            !timingSafeEqual(signature, expectedSignature)
        ) {
            this.logger.warn(
                '[FacebookMetaWebhookController] signed_request com assinatura inválida',
            );
            throw new UnauthorizedException('Assinatura inválida');
        }

        const payloadJson = Buffer.from(encodedPayload, 'base64url').toString('utf8');
        const payload = JSON.parse(payloadJson) as MetaSignedRequestPayload;

        if (payload.algorithm?.toUpperCase() !== 'HMAC-SHA256') {
            throw new UnauthorizedException('Algoritmo não suportado');
        }

        return payload;
    }
}
