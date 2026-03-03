## Configuração WhatsApp / Meta (Embedded Signup / COEX)

Para que o fluxo de Embedded Signup / COEX do WhatsApp funcione com o backend, é
necessário configurar algumas variáveis de ambiente e o webhook na Meta.

### Variáveis de ambiente

No arquivo `.env` (veja o exemplo em `.env.example`), preencha:

- `META_APP_ID`: ID do app da Meta usado no Embedded Signup / COEX.
- `META_APP_SECRET`: secret do app da Meta.
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: token arbitrário usado para validar o webhook.

Esses valores são usados por:

- `META_APP_ID` e `META_APP_SECRET`: no serviço `WhatsAppConnectionsService`, que
  troca o `code` recebido do Embedded Signup por um `access_token` da Cloud API.
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: no controller `WhatsappWebhookController`, que
  valida a chamada de verificação de webhook da Meta (`hub.mode`, `hub.verify_token`,
  `hub.challenge`).

### URL de webhook na Meta

Ao configurar o app da Meta para WhatsApp Cloud API, defina a URL de webhook como:

- `https://<seu-dominio>/webhook/whatsapp`

Essa rota é atendida pelo backend e é responsável por:

- Responder à verificação inicial de webhook (`GET /webhook/whatsapp`).
- Receber mensagens reais do WhatsApp (`POST /webhook/whatsapp`) e encaminhá‑las
  para o módulo Presencia.
