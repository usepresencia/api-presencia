# Presencia — Fluxos e Eventos de Domínio

Documento de referência dos fluxos do módulo Presencia e de todos os eventos de domínio disparados e consumidos.

---

## Visão geral

O Presencia se organiza em **três grandes fluxos**:

- **Conversa:** O cliente manda uma mensagem (WhatsApp ou app) → o sistema grava e, se a auto-resposta estiver ligada, a IA responde (e pode agendar, cancelar, listar horários etc.).
- **Agendamento:** Alguém cria um agendamento (app, profissional ou IA) → o sistema agenda lembretes (24h e 2h antes) e, se aplicável, confirmação ativa; quando o atendimento é finalizado, agenda pedido de feedback e pode sugerir reagendar.
- **Proativo:** Um cron roda de minuto em minuto; para cada "tarefa agendada" (lembrete, feedback, reengajamento), o sistema manda uma mensagem no WhatsApp e registra notificação.

Para ver o quadro completo antes dos detalhes técnicos, use os [diagramas na seção 3](#3-fluxos-principais) e a tabela de [tipos de evento](#1-tipos-de-evento-e-onde-são-emitidos).

### Glossário

| Termo            | Significado                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Contact**      | Pessoa que interage com o tenant (identificada por telefone no WhatsApp ou por usuário no app).                      |
| **Conversation** | Thread de mensagens com um contact (uma por canal: WhatsApp ou app).                                                 |
| **Message**      | Uma mensagem na conversa (sender: client, professional ou presencia; channel: whatsapp ou app).                      |
| **TriggerTask**  | Tarefa agendada para envio proativo (lembrete, feedback, reengajamento etc.).                                        |
| **stage**        | Estágio do contact no funil: new → engaged → customer → loyal (ou inactive).                                         |
| **snapshot**     | Resumo de comportamento do contact (reliabilityScore, visitas, no-show, recorrência) usado pela IA e pelos triggers. |

---

## 1. Tipos de evento e onde são emitidos

A tabela abaixo é a referência técnica; o **onde** e **quando** cada evento aparece nos fluxos está descrito na [seção 3](#3-fluxos-principais) e nos diagramas.

| Tipo                        | Onde é emitido                                                                                                                                | Fonte (source)                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| **MESSAGE_INBOUND**         | `WhatsappWebhookController` (após criar mensagem do cliente)                                                                                  | WHATSAPP                       |
| **MESSAGE_OUTBOUND_AI**     | `PresenciaService` (resposta da IA); `OutboundOrchestratorService` (mensagem proativa)                                                        | PRESENCIA                      |
| **MESSAGE_OUTBOUND_HUMAN**  | _(não emitido atualmente)_                                                                                                                    | —                              |
| **APPOINTMENT_CREATED**     | `client/application/appointments`; `professional/application/appointments`; `presencia/application/tools/tools-registry` (create_appointment) | APP / PROFESSIONAL / PRESENCIA |
| **APPOINTMENT_CONFIRMED**   | _(não emitido atualmente; apenas consumido por ContactLifecycleListener)_                                                                     | —                              |
| **APPOINTMENT_CANCELLED**   | _(não emitido atualmente; consumido por TriggerEvaluationListener e SnapshotUpdater)_                                                         | —                              |
| **APPOINTMENT_RESCHEDULED** | _(não emitido atualmente; consumido por SnapshotUpdater)_                                                                                     | —                              |
| **APPOINTMENT_COMPLETED**   | `professional/application/appointments` (finalizar atendimento)                                                                               | PROFESSIONAL                   |
| **APPOINTMENT_NO_SHOW**     | _(não emitido atualmente; consumido por SnapshotUpdater e métricas)_                                                                          | —                              |
| **CONTACT_CREATED**         | `WhatsappWebhookController` (primeiro contato WhatsApp)                                                                                       | WHATSAPP                       |
| **CONTACT_STAGE_CHANGED**   | `ContactLifecycleListener` (após atualizar stage do contact)                                                                                  | SYSTEM                         |
| **CONTACT_BLOCKED**         | _(não emitido atualmente)_                                                                                                                    | —                              |
| **TRIGGER_FIRED**           | _(não emitido; executor emite TRIGGER_COMPLETED/FAILED)_                                                                                      | —                              |
| **TRIGGER_COMPLETED**       | `TriggerExecutorService` (task executada com sucesso)                                                                                         | SYSTEM                         |
| **TRIGGER_FAILED**          | `TriggerExecutorService` (task falhou após maxAttempts)                                                                                       | SYSTEM                         |
| **NOTIFICATION_SENT**       | `NotificationDeliveryService.createAndSend`                                                                                                   | SYSTEM                         |
| **NOTIFICATION_DELIVERED**  | `NotificationDeliveryService.markDelivered`                                                                                                   | SYSTEM                         |
| **NOTIFICATION_READ**       | `NotificationDeliveryService.markRead`                                                                                                        | SYSTEM                         |
| **PROFESSIONAL_SIGNAL**     | `professional/application/signals/appointment-signal.service`                                                                                 | PROFESSIONAL                   |

**Observação:** Mensagens enviadas pelo **app** (ChatController `POST /conversation/message` e `POST /conversation/:id/message`) **não** disparam `MESSAGE_INBOUND`; apenas o webhook WhatsApp dispara.

---

## 2. Listeners (quem consome eventos)

Todos escutam o tópico `DOMAIN_EVENT_TOPIC` (`domain.event`).

| Listener                           | Arquivo                                       | Eventos que reage                                                                                               | Ação                                                                                                                |
| ---------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **DomainEventPersistenceListener** | `events/domain-event-persistence.listener.ts` | Todos                                                                                                           | Persiste o evento na tabela `DomainEvent`.                                                                          |
| **ContactLifecycleListener**       | `events/contact-lifecycle.listener.ts`        | MESSAGE_INBOUND, APPOINTMENT_CREATED, APPOINTMENT_CONFIRMED, APPOINTMENT_COMPLETED                              | Atualiza `Contact.stage` (new → engaged → customer → loyal) e emite **CONTACT_STAGE_CHANGED** quando sobe de stage. |
| **TriggerEvaluationListener**      | `proactive/trigger-evaluator.service.ts`      | APPOINTMENT_CREATED, APPOINTMENT_COMPLETED, APPOINTMENT_CANCELLED                                               | Cria/cancela `TriggerTask` (lembretes, confirmação, feedback, recorrência, sinal pro).                              |
| **BehaviorSnapshotListener**       | `behavioral/snapshot-updater.service.ts`      | APPOINTMENT_COMPLETED, APPOINTMENT_NO_SHOW, APPOINTMENT_CANCELLED, APPOINTMENT_RESCHEDULED, PROFESSIONAL_SIGNAL | Atualiza `ContactBehaviorSnapshot` (reliabilityScore, visitas, no-show, etc.).                                      |

---

## 3. Fluxos principais

Os três fluxos abaixo são independentes no disparo, mas conectados pelos eventos: a conversa e o agendamento emitem eventos que o fluxo proativo usa (TriggerTasks criadas pelo TriggerEvaluationListener).

### 3.1 Fluxo da conversa

Mensagem que entra (WhatsApp ou app), processamento pela IA, resposta.

```mermaid
sequenceDiagram
    participant Cliente
    participant Webhook
    participant Contact
    participant Conversation
    participant Message
    participant EventEmitter
    participant Listeners
    participant PresenciaService
    participant IA

    Cliente->>Webhook: Mensagem WhatsApp
    Webhook->>Contact: Upsert contact
    Webhook->>Conversation: Find ou create
    Webhook->>Message: Cria mensagem cliente
    Webhook->>EventEmitter: CONTACT_CREATED (se novo)
    Webhook->>EventEmitter: MESSAGE_INBOUND
    EventEmitter->>Listeners: Persistence, Lifecycle
    alt autoReplyEnabled
        Webhook->>PresenciaService: processMessage
        PresenciaService->>IA: Histórico + tools
        IA-->>PresenciaService: Resposta ou tool calls
        PresenciaService->>Message: Grava resposta
        PresenciaService->>EventEmitter: MESSAGE_OUTBOUND_AI
        PresenciaService->>Cliente: Envia via WhatsApp
    end
```

#### 3.1.1 Mensagem entrando pelo WhatsApp

1. **WhatsappWebhookController** recebe o webhook.
2. Upsert **Contact** (por `phoneE164`), atualiza `lastInboundAt` / `lastMessageAt`.
3. Se contacto novo → emite **CONTACT_CREATED**.
4. Find ou create **Conversation** (tenantId + clientIdentifier).
5. Cria **Message** (sender: client, channel: whatsapp).
6. Emite **MESSAGE_INBOUND** (contactId, conversationId, payload com contentLength e channel).
7. WebSocket: `emitNewMessage` para o tenant.
8. Se `conversation.autoReplyEnabled` → chama **PresenciaService.processMessage** (ver 3.1.3).
9. Resposta da Presencia é enviada ao WhatsApp via channel provider e (se houver) ao WebSocket.

**Eventos neste fluxo:** CONTACT_CREATED (condicional), MESSAGE_INBOUND.

#### 3.1.2 Mensagem entrando pelo App (ChatController)

1. **ChatController** `POST /conversation/message` ou `POST /conversation/:id/message`.
2. Find ou create **Conversation** (tenantId + userId ou por id).
3. Cria **Message** (sender: client ou professional, channel: app ou whatsapp).
4. Se canal WhatsApp e provider disponível, envia a mensagem para o WhatsApp.
5. WebSocket: `emitNewMessage`.
6. Se não for do profissional e `autoReplyEnabled` → **PresenciaService.processMessage** (ver 3.1.3).
7. Cria mensagem da Presencia; se canal WhatsApp, envia via provider; WebSocket `emitNewMessage`.

**Eventos neste fluxo:** Nenhum evento de domínio é emitido para mensagens do app (apenas WhatsApp emite MESSAGE_INBOUND).

#### 3.1.3 Processamento de mensagem (PresenciaService)

1. **PresenciaService.processMessage** (chamado pelo webhook WhatsApp ou pelo ChatController).
2. Get Presencia level, perfil de personalidade, estado da conversa, histórico.
3. **IntentDetectorService** detecta intenção (e pendências como fluxo de agendamento).
4. Atualiza **ConversationState** (pendingFlow etc.).
5. Carrega **ContactBehaviorSnapshot** para política de comportamento (SMOOTH / FIRM).
6. Monta system prompt, chama **IA** com histórico e ferramentas (tools).
7. Se a IA devolver tool calls → **ToolsRegistryService** executa (create_appointment, confirm_appointment, cancel_appointment, list_slots, etc.).
8. Em **create_appointment** (tools-registry): após salvar appointment → emite **APPOINTMENT_CREATED** (source PRESENCIA). _confirm/cancel não emitem evento hoje._
9. Resposta final da IA é gravada como mensagem (presencia) e enviada pelo canal (WhatsApp ou app).
10. **PresenciaService** emite **MESSAGE_OUTBOUND_AI** (tenantId, contactId, conversationId, payload).

**Eventos neste fluxo:** APPOINTMENT_CREATED (se tool create_appointment for usada), MESSAGE_OUTBOUND_AI.

---

### 3.2 Fluxo do agendamento

Criar / finalizar / cancelar; o que cada listener faz.

```mermaid
flowchart LR
    subgraph criacao [Criação]
        A[Client_Professional_IA] -->|persiste| B[APPOINTMENT_CREATED]
    end
    subgraph listenersCriacao [Reagem a CREATED]
        B --> P[Persistence]
        B --> L[Lifecycle]
        B --> T[TriggerEvaluation]
    end
    T -->|cria| R24[REMINDER_24H]
    T -->|cria| R2[REMINDER_2H]
    T -->|opcional| AC[ACTIVE_CONFIRMATION]

    subgraph finalizacao [Finalização]
        F[Professional_finaliza] -->|emite| C[APPOINTMENT_COMPLETED]
        F -->|emite| PS[PROFESSIONAL_SIGNAL]
    end
    subgraph listenersFinal [Reagem a COMPLETED/SIGNAL]
        C --> P
        C --> L
        C --> T
        C --> S[Snapshot]
        PS --> S
    end
    T -->|cancela| R24
    T -->|cancela| R2
    T -->|cria| PVF[POST_VISIT_FEEDBACK]
    T -->|cria| PVS[POST_VISIT_PRO_SIGNAL]
    T -->|opcional| RS[RECURRENCE_SUGGEST]
```

#### 3.2.1 Agendamento pelo client ou professional (API)

1. **Client** ou **Professional** cria appointment via serviço de appointments.
2. Após persistir, o serviço emite **APPOINTMENT_CREATED** (tenantId, contactId, appointmentId, payload com dateTime, source APP ou PROFESSIONAL).
3. Listeners: Persistence, ContactLifecycle (pode subir stage para customer), **TriggerEvaluation** (cria TriggerTasks: REMINDER_24H, REMINDER_2H, opcional ACTIVE_CONFIRMATION).

**Eventos:** APPOINTMENT_CREATED.

#### 3.2.2 Finalização de atendimento (Professional)

1. **Professional AppointmentsService** marca appointment como finalizado.
2. Emite **APPOINTMENT_COMPLETED** (tenantId, contactId, appointmentId, payload).
3. Emite **PROFESSIONAL_SIGNAL** para o mesmo appointment (payload para o profissional).
4. Listeners: Persistence; ContactLifecycle (pode subir para loyal se ≥3 finalized); **TriggerEvaluation** (cria POST_VISIT_FEEDBACK e POST_VISIT_PRO_SIGNAL, cancela REMINDER_24H/2H/ACTIVE_CONFIRMATION, opcional RECURRENCE_SUGGEST); **BehaviorSnapshot** (atualiza snapshot).

**Eventos:** APPOINTMENT_COMPLETED, PROFESSIONAL_SIGNAL.

#### 3.2.3 Cancelamento de agendamento (Presencia tool)

1. Cliente cancela via IA (tool **cancel_appointment**).
2. **ToolsRegistryService.cancelAppointment** valida contactId, findById, status pending/confirmed.
3. Atualiza status para cancelled, chama **notifyStatusChanged**.
4. _(Hoje não emite APPOINTMENT_CANCELLED; se for emitido no futuro, TriggerEvaluation cancelará TriggerTasks e SnapshotUpdater atualizará o snapshot.)_

**Eventos:** Nenhum evento de domínio emitido atualmente.

#### 3.2.4 Tipos de TriggerTask criados

| Tipo                  | Criado por                                 | Quando                                                        |
| --------------------- | ------------------------------------------ | ------------------------------------------------------------- |
| REMINDER_24H          | TriggerEvaluation (onAppointmentCreated)   | 24h antes do horário do agendamento                           |
| REMINDER_2H           | TriggerEvaluation (onAppointmentCreated)   | 2h antes                                                      |
| ACTIVE_CONFIRMATION   | TriggerEvaluation (onAppointmentCreated)   | 48h antes, só se reliabilityScore < 0.7                       |
| POST_VISIT_FEEDBACK   | TriggerEvaluation (onAppointmentCompleted) | 2h após data do atendimento                                   |
| POST_VISIT_PRO_SIGNAL | TriggerEvaluation (onAppointmentCompleted) | Imediato (scheduledFor = now)                                 |
| RECURRENCE_SUGGEST    | TriggerEvaluation (onAppointmentCompleted) | avgDaysBetweenVisits - 3 dias (se isRecurrent)                |
| REENGAGE_30D          | ReengageScannerService (cron 0 9 \* \* \*) | Contatos customer/loyal sem visita ou recorrentes "atrasados" |

**Eventos neste fluxo (resumo):** APPOINTMENT_CREATED (3.2.1), APPOINTMENT_COMPLETED e PROFESSIONAL_SIGNAL (3.2.2); cancelamento hoje não emite evento (3.2.3).

---

### 3.3 Fluxo proativo

Cron, executor, envio, notificações.

```mermaid
sequenceDiagram
    participant Cron
    participant TriggerExecutor
    participant OutboundOrchestrator
    participant WhatsApp
    participant Message
    participant EventEmitter
    participant NotificationDelivery

    Cron->>TriggerExecutor: A cada minuto
    TriggerExecutor->>TriggerExecutor: Busca tasks PENDING
    loop Para cada task
        TriggerExecutor->>TriggerExecutor: RUNNING, attempts+1
        TriggerExecutor->>OutboundOrchestrator: send(triggerType, contactId...)
        OutboundOrchestrator->>Message: Cria mensagem
        OutboundOrchestrator->>WhatsApp: Envia template
        OutboundOrchestrator->>EventEmitter: MESSAGE_OUTBOUND_AI
        OutboundOrchestrator->>NotificationDelivery: createAndSend
        NotificationDelivery->>EventEmitter: NOTIFICATION_SENT
        TriggerExecutor->>TriggerExecutor: DONE
        TriggerExecutor->>EventEmitter: TRIGGER_COMPLETED
    end
    Note over TriggerExecutor,EventEmitter: Se falha após maxAttempts: TRIGGER_FAILED
```

#### 3.3.1 Execução de triggers (proativos)

1. **TriggerExecutorService** (cron a cada minuto) busca **TriggerTask** com status PENDING e `scheduledFor <= now`.
2. Marca task como RUNNING, incrementa attempts.
3. **OutboundOrchestratorService.send**: carrega contact, resolve template por triggerType, find/create conversation, cria mensagem, envia via channel (WhatsApp), atualiza contact lastOutboundAt/lastMessageAt.
4. Emite **MESSAGE_OUTBOUND_AI** (tenantId, contactId, conversationId, appointmentId, payload com triggerType).
5. **NotificationDeliveryService.createAndSend** → emite **NOTIFICATION_SENT** (e cria NotificationDelivery).
6. Task marcada como DONE → emite **TRIGGER_COMPLETED**.
7. Se falha e attempts >= maxAttempts → task FAILED → emite **TRIGGER_FAILED**.

**Eventos neste fluxo:** MESSAGE_OUTBOUND_AI, NOTIFICATION_SENT, TRIGGER_COMPLETED ou TRIGGER_FAILED.

#### 3.3.2 Notificações (delivery e leitura)

1. **createAndSend** (usado pelo OutboundOrchestrator após enviar mensagem proativa): frequency check → create NotificationDelivery (SENT) → emite **NOTIFICATION_SENT**.
2. **markDelivered** (chamado externamente, ex. webhook): atualiza delivery para DELIVERED → emite **NOTIFICATION_DELIVERED**.
3. **markRead**: atualiza para READ → emite **NOTIFICATION_READ**.

**Eventos:** NOTIFICATION_SENT, NOTIFICATION_DELIVERED, NOTIFICATION_READ.

#### 3.3.3 Reengajamento (cron)

1. **ReengageScannerService** (diário 9h): busca contactos customer/loyal, não bloqueados, com behaviorSnapshot recurrente ou lastInboundAt &gt; 30 dias.
2. Cria **TriggerTask** tipo REENGAGE_30D (idempotency por contact + mês).
3. Execução fica a cargo do **TriggerExecutorService** (mesmo fluxo 3.3.1).

**Eventos neste fluxo:** Os mesmos do fluxo de execução de trigger (MESSAGE_OUTBOUND_AI, NOTIFICATION_SENT, TRIGGER_COMPLETED/FAILED).

---

## 4. Resumo por origem do evento

- **WHATSAPP:** CONTACT_CREATED, MESSAGE_INBOUND.
- **PRESENCIA:** MESSAGE_OUTBOUND_AI, APPOINTMENT_CREATED (via tool).
- **APP:** APPOINTMENT_CREATED (client).
- **PROFESSIONAL:** APPOINTMENT_CREATED, APPOINTMENT_COMPLETED, PROFESSIONAL_SIGNAL.
- **SYSTEM:** CONTACT_STAGE_CHANGED, TRIGGER_COMPLETED, TRIGGER_FAILED, NOTIFICATION_SENT, NOTIFICATION_DELIVERED, NOTIFICATION_READ.

---

## 5. Eventos definidos mas não emitidos (possível evolução)

- **MESSAGE_OUTBOUND_HUMAN**: mensagens enviadas por humano (ex. profissional pelo chat).
- **APPOINTMENT_CONFIRMED**: após confirmar agendamento (tool ou API).
- **APPOINTMENT_CANCELLED**: após cancelar (tool ou API).
- **APPOINTMENT_RESCHEDULED**: após reagendar.
- **APPOINTMENT_NO_SHOW**: quando profissional marca no-show.
- **CONTACT_BLOCKED**: quando contacto bloqueia o canal.
- **TRIGGER_FIRED**: opcional, no início da execução da task (hoje só COMPLETED/FAILED).

Quando esses eventos forem emitidos, os listeners já configurados (ContactLifecycle, TriggerEvaluation, SnapshotUpdater) passarão a reagir conforme a tabela da seção 2.
