import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomInt } from 'crypto';
import { WhatsAppConnectionStatus } from '@prisma/client';
import { MetaWhatsAppClient } from '../infrastructure/channels/whatsapp/meta-whatsapp.client';
import { EncryptionService } from '@/shared/infrastructure/crypto/encryption.service';
import { mapWhatsAppHealth, sumConversationsToday } from './whatsapp-health.mapper';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';
import type { RegisterResult, WhatsAppBlocker } from '../domain/whatsapp-health.types';

/** Meta: PIN de duas etapas divergente do já configurado no número. */
const ERROR_CODE_PIN_MISMATCH = 133005;

/** Meta: número já registrado em outra conta do WhatsApp (app ou outro WABA). */
const ERROR_SUBCODE_NUMBER_REGISTERED_ELSEWHERE = 2388001;

const PIN_ACTION_URL = 'https://business.facebook.com/wa/manage/phone-numbers/';

/**
 * Orquestra a ativação síncrona no connect (Abordagem A do spec):
 * subscribe → health → register quando o health pede (141000) → persistência.
 * O health_status da Meta é a autoridade; o connection_type da UI é apenas dica.
 * @module presencia/application
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class WhatsAppActivationService {
    private readonly logger = new Logger(WhatsAppActivationService.name);

    constructor(
        private readonly metaClient: MetaWhatsAppClient,
        private readonly encryption: EncryptionService,
        private readonly config: ConfigService,
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
    ) {}

    /**
     * Executa a sequência completa de ativação e persiste o resultado.
     * Nunca lança por falha da Meta: degrada para status/blocker acionável.
     */
    async activate(
        connection: WhatsAppConnectionEntity,
        accessToken: string,
    ): Promise<WhatsAppConnectionEntity> {
        const appSecret = this.config.get<string>('META_APP_SECRET') ?? '';

        const subscribed = await this.metaClient.subscribeAppToWaba(
            connection.whatsAppBusinessAccountId,
            accessToken,
            appSecret,
        );

        let raw = await this.metaClient.getPhoneHealth(connection.phoneNumberId, accessToken);
        let health = mapWhatsAppHealth(raw);
        const extraBlockers: WhatsAppBlocker[] = [];
        let registered = false;
        let registerFailed = false;

        if (health.needsRegister) {
            try {
                let pin: string | null = null;
                if (connection.twoStepPin) {
                    try {
                        pin = this.encryption.decrypt(connection.twoStepPin);
                    } catch (err) {
                        // Payload corrompido ou chave trocada: segue para gerar um PIN novo.
                        this.logger.warn(
                            `[WhatsAppActivationService] PIN armazenado da conexão ${connection.id} não pôde ser decifrado, gerando um novo: ${(err as Error).message}`,
                        );
                    }
                }
                if (!pin) {
                    pin = randomInt(0, 1_000_000).toString().padStart(6, '0');
                    await this.connectionRepo.updateHealth(connection.id, {
                        twoStepPin: this.encryption.encrypt(pin),
                    });
                }
                const result = await this.metaClient.registerPhone(
                    connection.phoneNumberId,
                    pin,
                    accessToken,
                );
                if (result.ok) {
                    registered = true;
                    raw = await this.metaClient.getPhoneHealth(
                        connection.phoneNumberId,
                        accessToken,
                    );
                    health = mapWhatsAppHealth(raw);
                } else {
                    // Sem retry: repetir register com PIN divergente pode bloquear o número na Meta.
                    registerFailed = true;
                    extraBlockers.push(this.buildRegisterBlocker(result));
                }
            } catch (err) {
                // Falha ao preparar o PIN (ex.: ENCRYPTION_KEY ausente/inválida) não pode
                // derrubar o connect: degrada para status/blocker com copy de usuário.
                // O detalhe técnico fica só no log, pois a ação é de operação, não do tenant.
                this.logger.error(
                    `[WhatsAppActivationService] Falha ao preparar registro da conexão ${connection.id} (verifique ENCRYPTION_KEY): ${(err as Error).message}`,
                );
                registerFailed = true;
                extraBlockers.push({
                    code: 0,
                    entity: 'PHONE_NUMBER',
                    message: 'Não foi possível preparar o registro do número na Cloud API.',
                    solution:
                        'Falha interna do sistema. Contate o suporte e reconecte o número em seguida.',
                });
            }
        }

        if (!subscribed) {
            extraBlockers.push({
                code: 0,
                entity: 'APP',
                message: 'O webhook não foi assinado no WABA. Sem ele não chegam mensagens.',
                solution: 'Tente reconectar o número. Se persistir, contate o suporte.',
            });
        }

        const metadata = connection.phoneNumberMasked
            ? null
            : await this.metaClient.getPhoneMetadata(connection.phoneNumberId, accessToken);

        await this.connectionRepo.updateHealth(connection.id, {
            detectedMode: registered ? 'cloud_api' : health.mode,
            healthBlockers: [...health.blockers, ...extraBlockers],
            canReceive: health.canReceive,
            canSendBusinessInitiated: health.canSendBusinessInitiated,
            lastHealthCheckAt: raw ? new Date() : null,
            ...(metadata?.display_phone_number && {
                phoneNumberMasked: metadata.display_phone_number,
            }),
        });

        const status = this.resolveStatus({ subscribed, registerFailed, raw, health });
        await this.connectionRepo.updateStatus(connection.id, { status });

        return (await this.connectionRepo.findById(connection.id)) ?? connection;
    }

    /**
     * Re-consulta o health e atualiza o cache (refresh da tela e webhooks de estado).
     * Falha de health não altera nada; o próximo refresh tenta de novo.
     */
    async refreshHealth(connection: WhatsAppConnectionEntity): Promise<WhatsAppConnectionEntity> {
        const token = this.resolveAccessToken(connection);
        if (!token) {
            this.logger.warn(
                `[WhatsAppActivationService] Sem token para refresh da conexão ${connection.id}`,
            );
            return connection;
        }
        const raw = await this.metaClient.getPhoneHealth(connection.phoneNumberId, token);
        if (!raw) {
            return connection;
        }
        const health = mapWhatsAppHealth(raw);

        // Quality rating, verificação do negócio e uso do dia são consultas à
        // parte (não fazem parte do health_status) — best-effort, cada uma
        // degrada pra null/0 na própria falha sem derrubar o refresh do health.
        const [metadata, verification, analytics] = await Promise.all([
            this.metaClient.getPhoneMetadata(connection.phoneNumberId, token),
            this.metaClient.getBusinessVerification(connection.whatsAppBusinessAccountId, token),
            this.metaClient.getConversationAnalyticsToday(
                connection.whatsAppBusinessAccountId,
                token,
            ),
        ]);
        const usedToday = sumConversationsToday(analytics);

        await this.connectionRepo.updateHealth(connection.id, {
            // Modo já detectado não regride para o palpite do mapper.
            detectedMode:
                connection.detectedMode !== 'unknown' ? connection.detectedMode : health.mode,
            healthBlockers: health.blockers,
            canReceive: health.canReceive,
            canSendBusinessInitiated: health.canSendBusinessInitiated,
            lastHealthCheckAt: new Date(),
            qualityRating: metadata?.quality_rating ?? connection.qualityRating,
            businessVerificationStatus:
                verification?.business_verification_status ?? connection.businessVerificationStatus,
            messagingLimitTier:
                metadata?.whatsapp_business_manager_messaging_limit ??
                connection.messagingLimitTier,
            conversationsUsedToday: usedToday,
            usageCheckedAt: new Date(),
        });
        if (health.canReceive && connection.status !== WhatsAppConnectionStatus.connected) {
            await this.connectionRepo.updateStatus(connection.id, {
                status: WhatsAppConnectionStatus.connected,
            });
        }
        return (await this.connectionRepo.findById(connection.id)) ?? connection;
    }

    /** Token do negócio (BYOA) ou token de sistema da plataforma. */
    private resolveAccessToken(connection: WhatsAppConnectionEntity): string | null {
        return connection.accessToken || this.config.get<string>('META_SYSTEM_USER_TOKEN') || null;
    }

    private buildRegisterBlocker(result: Extract<RegisterResult, { ok: false }>): WhatsAppBlocker {
        if (result.errorCode === ERROR_CODE_PIN_MISMATCH) {
            return {
                code: ERROR_CODE_PIN_MISMATCH,
                entity: 'PHONE_NUMBER',
                message: 'Este número já tem um PIN de verificação em duas etapas configurado.',
                solution:
                    'Redefina o PIN de duas etapas no WhatsApp Business Manager e reconecte o número.',
                actionUrl: PIN_ACTION_URL,
            };
        }
        if (result.errorSubcode === ERROR_SUBCODE_NUMBER_REGISTERED_ELSEWHERE) {
            return {
                code: ERROR_SUBCODE_NUMBER_REGISTERED_ELSEWHERE,
                entity: 'PHONE_NUMBER',
                message:
                    result.errorUserMsg ??
                    'Este número já está registrado em outra conta do WhatsApp.',
                solution:
                    'Desconecte o número da conta do WhatsApp existente no WhatsApp Business Manager e reconecte no Presencia.',
                actionUrl: PIN_ACTION_URL,
            };
        }
        return {
            code: result.errorCode ?? 0,
            entity: 'PHONE_NUMBER',
            message: `Falha ao registrar o número na Cloud API: ${result.errorMessage}`,
            solution: 'Verifique o número no WhatsApp Business Manager e reconecte.',
            actionUrl: PIN_ACTION_URL,
        };
    }

    private resolveStatus(params: {
        subscribed: boolean;
        registerFailed: boolean;
        raw: unknown;
        health: { canReceive: boolean };
    }): WhatsAppConnectionStatus {
        if (!params.subscribed || params.registerFailed) {
            return WhatsAppConnectionStatus.error;
        }
        if (!params.raw) {
            // Health indisponível: mantém otimista; o refresh da tela corrige depois.
            return WhatsAppConnectionStatus.connected;
        }
        return params.health.canReceive
            ? WhatsAppConnectionStatus.connected
            : WhatsAppConnectionStatus.error;
    }
}
