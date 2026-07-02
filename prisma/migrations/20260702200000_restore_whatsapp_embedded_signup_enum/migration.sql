-- Restaura o valor 'embedded_signup' no enum WhatsAppConnectionType.
-- Foi removido por engano na migration 20260402210751_add_meta_plataform_signup
-- (que deveria apenas ADICIONAR 'platform_exclusive', mas substituiu o enum
-- inteiro por ('coex', 'platform_exclusive'), descartando 'embedded_signup').
-- Desde então, toda tentativa de criar uma conexão WhatsApp via o fluxo
-- Embedded Signup falha na gravação (Postgres rejeita o valor do enum).
ALTER TYPE "WhatsAppConnectionType" ADD VALUE 'embedded_signup';
