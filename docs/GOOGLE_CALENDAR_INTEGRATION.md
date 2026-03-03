## Integração Google Calendar (AgendaFlow)

Este documento resume como funciona a integração com Google Calendar no backend.

### 1. Variáveis de ambiente

Definidas em `.env` (veja exemplo em `.env.example`):

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI` – URL de callback que o Google chamará após o consent (por exemplo `https://<dominio>/google/calendar/callback` em produção).

### 2. Fluxo de conexão do profissional

1. Front chama `GET /google/calendar/auth-url?professionalProfileId=...` (rota em
   `GoogleCalendarAuthController`).
2. Backend monta a URL de consent do Google usando `GoogleOAuthService.getAuthUrl(state)`,
   onde `state` inclui `tenantId`, `userId` e `professionalProfileId`.
3. Usuário autentica no Google e concede acesso ao Calendar.
4. Google redireciona para `GET /google/calendar/callback?code=...&state=...`
   (`GoogleCalendarCallbackController`), que:
    - decodifica o `state`,
    - troca o `code` por tokens (`GoogleOAuthService.exchangeCodeForTokens`),
    - cria/atualiza um `GoogleCalendarConnection` com `refreshToken`, `accessToken`,
      `accessTokenExpiresAt` e `calendarId` (MVP: `primary`).

### 3. Registro de watch (push notifications)

Para receber notificações de mudanças no calendário:

1. Front chama `POST /google/calendar/watch` com `professionalProfileId` no body.
2. Controller resolve `tenantId` via `TenantContext`, obtém o `GoogleCalendarConnection`
   e chama `GoogleCalendarService.startWatch(connection, callbackUrl)`.
3. `startWatch` faz `POST /calendars/{calendarId}/events/watch` com `type: "web_hook"`
   e URL `callbackUrl` (ex.: `https://<dominio>/webhook/google/calendar`), salvando
   `watchChannelId`, `watchResourceId` e `watchExpiration` na conexão.

### 4. Webhook de mudanças do Google

- Endpoint: `POST /webhook/google/calendar` (`GoogleCalendarWebhookController`).
- Google envia cabeçalhos `X-Goog-Channel-ID` e `X-Goog-Resource-ID`.
- O backend:
    - resolve `GoogleCalendarConnection` correspondente (canal/recurso),
    - garante `accessToken` válido via `GoogleCalendarService.ensureAccessToken`,
    - faz `GET /calendar/v3/calendars/{calendarId}/events` com intervalo padrão
      (`timeMin = now - 1d`, `timeMax = now + 30d`),
    - converte cada evento em um `CalendarBlock` com `source = "google"` usando
      `CalendarBlockPrismaRepository.upsertBlock`.

### 5. Bloqueios na disponibilidade (CalendarBlock)

- Modelos `GoogleCalendarConnection` e `CalendarBlock` vivem em `prisma/schema.prisma`.
- `AvailabilitySlotsService` injeta `ICalendarBlockRepository` e, para cada dia:
    - carrega blocos `CalendarBlock` do profissional (filtrando `source = "google"`),
    - converte para janelas ocupadas (em minutos) e mescla com janelas de appointments,
    - subtrai essas janelas do horário de trabalho (`ProfessionalAvailability`) para
      gerar slots livres.

### 6. Eventos criados no AgendaFlow → Google

- Quando um agendamento é criado:
    - `AppointmentsService.create` (cliente) e `ProfessionalAppointmentsService.create`
      emitem `DomainEvent` do tipo `APPOINTMENT_CREATED`.
    - `GoogleCalendarSyncListener` escuta o evento, carrega o `Appointment` e,
      se houver `GoogleCalendarConnection` ativa para o par tenant/profissional,
      chama `GoogleCalendarService.createEventFromAppointment` para criar o evento
      correspondente no Google Calendar desse profissional.
