-- Sprint 2 #2.9 — Monitor de token WhatsApp
-- Adiciona accessTokenExpiresAt à tabela WhatsAppConnection, alinhando com
-- GoogleCalendarConnection que já tem o mesmo campo.
-- Campo nulo para conexões platform_exclusive (token gerenciado internamente).

ALTER TABLE "WhatsAppConnection"
ADD COLUMN "accessTokenExpiresAt" TIMESTAMP(3);

-- Adiciona WHATSAPP_TOKEN_EXPIRED ao enum DomainEventType para persistência no audit log
ALTER TYPE "DomainEventType" ADD VALUE IF NOT EXISTS 'WHATSAPP_TOKEN_EXPIRED';
