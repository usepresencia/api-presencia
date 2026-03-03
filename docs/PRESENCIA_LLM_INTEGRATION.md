# Presencia — Integração com LLM e Tools

Documento de referência sobre **como o módulo Presencia usa LLM**, quais pontos de integração existem, quais dados são enviados e como as _tools_ (function calling) interagem com o backend.

---

## 1. Pontos de integração com LLM

- **Provider OpenAI**  
  Arquivo: `src/presencia/infrastructure/ai/openai.provider.ts`  
  Responsável por:
    - Encapsular o cliente `OpenAI` (SDK oficial).
    - Receber `ChatOptions` (mensagens, tools, systemPrompt, temperature).
    - Mapear para o formato de `chat.completions.create`.
    - Retornar apenas:
        - `content: string` — texto da resposta do modelo.
        - `toolCalls?: ToolCall[]` — chamadas de ferramenta solicitadas pelo modelo.

- **Classificador de intenção (Intent)**  
  Arquivo: `src/presencia/application/intent/ai-intent.strategy.ts`  
  Responsável por:
    - Montar um _prompt de sistema_ de classificação de intenção com a lista fixa de intents (`booking`, `cancel`, `reschedule`, `confirmation`, `inquiry`, `greeting`, `farewell`, `other`).
    - Enviar para o `IConversationalAiProvider` apenas:
        - Um `system` informando as regras de classificação.
        - Um `user` com o texto da última mensagem e, opcionalmente, um resumo das 5 mensagens anteriores.
    - Interpretar a resposta como **uma única intenção canônica**.

- **Orquestração de conversa + tools**  
  Arquivo: `src/presencia/application/presencia.service.ts`  
  Responsável por:
    - Montar o _prompt de sistema_ principal com:
        - Persona/estilo (`PersonalityProfile`).
        - Políticas de comportamento (`BehaviorPolicy`).
        - Estado de conversa (`pendingFlow`, `unknownStreak` etc.).
    - Converter o histórico de mensagens (`Message`) em `ChatMessage[]`.
    - Chamar o `IConversationalAiProvider.chat` com:
        - `messages` (histórico + última interação).
        - `tools` (`PRESENCIA_TOOL_DEFINITIONS`).
        - `systemPrompt`.
    - Interpretar:
        - Resposta textual final ao usuário.
        - Chamadas de tools (`toolCalls`) que serão executadas por `ToolsRegistryService`.

- **Registro/execução de tools**  
  Arquivos:
    - Definição de tools: `src/presencia/application/tools/tools.definitions.ts`
    - Execução e orquestração: `src/presencia/application/tools/tools-registry.service.ts`
      Responsável por:
    - Mapear nomes de tools (ex.: `list_services`, `create_appointment`) para operações de domínio.
    - Validar e executar as chamadas de tools vindas do LLM.
    - Serializar resultados em JSON/texto, que depois são devolvidos ao LLM.

---

## 2. Dados enviados ao LLM

### 2.1 Mensagens e contexto de conversa

Origem: `PresenciaService.historyToChatMessages` e `AIIntentStrategy.detect`.

Enviado ao LLM:

- Texto de `contentText` das últimas mensagens (até 30 no total; 5 mais recentes para intenção).
- Marcações simples de mídia:
    - `"[Image attached]"` ou equivalente.
    - `"[Audio attached]"` ou equivalente.

Não são enviados:

- IDs internos de banco (`tenantId`, `contactId`, `conversationId`, etc.).
- Estruturas completas de entidades (Appointment, Contact, etc.).

### 2.2 Resultados de tools

Origem: `ToolsRegistryService` → `PresenciaService.processMessage`.

Formato:

- JSON serializado em **string**, com apenas os campos necessários para o fluxo conversacional.
- Exemplos:
    - `list_services`: `{ id, name, description, durationMinutes, price }`.
    - `list_appointments`: `{ id, dateTime, status, serviceName, professionalName }`.
    - `get_next_appointment`: `{ id, dateTime, status, professionalProfileId, serviceId }`.

Uso:

- Os resultados são reinjetados na conversa como mensagens específicas para o modelo, para que ele use esses dados ao elaborar a resposta para o usuário (sem acessar diretamente o banco).

---

## 3. Tools disponíveis para o LLM

Definidas em `src/presencia/application/tools/tools.definitions.ts` e executadas em `tools-registry.service.ts`.

### 3.1 Tools de serviços e disponibilidade

- **`list_services`**  
  Lista todos os serviços ativos do tenant.  
  Retorna: `[{ id, name, description, durationMinutes, price }]`.

- **`get_available_slots`**  
  Busca janelas disponíveis para um profissional em uma data.  
  Entradas: `{ tenantId, professionalProfileId, date, serviceId? }`.  
  Retorna:
    - Horários padrão (`standardStarts`).
    - Horários de encaixe rápido (`quickFitStarts`), ambos como arrays de ISO datetime.

### 3.2 Tools de agendamentos

- **`list_appointments`**  
  Lista agendamentos do contato corrente (escopado por `contactId`).  
  Retorna: `[{ id, dateTime, status, serviceName, professionalName }]`.

- **`create_appointment`**  
  Cria um novo agendamento.  
  Entradas: `{ tenantId, contactId, professionalProfileId, serviceId?, dateTime, notes? }`.  
  Além de salvar:
    - Emite evento de domínio **`APPOINTMENT_CREATED`**.
    - Pode disparar triggers (lembretes, confirmações ativas, etc.).

- **`confirm_appointment`**  
  Confirma um agendamento pendente para o contato da conversa.

- **`cancel_appointment`**  
  Cancela um agendamento pendente/confirmado, com razão opcional.

- **`reschedule_appointment`**  
  Atualiza data/hora de um agendamento, mantendo as demais informações.

- **`get_next_appointment`**  
  Retorna o próximo agendamento futuro do contato, se existir.

### 3.3 Tools de reviews

- **`submit_review`**  
  Permite ao contato avaliar um atendimento concluído.  
  Entradas: `{ appointmentId, contactId, rating (1–5), comment? }`.  
  Efeitos:
    - Cria `Review`.
    - Atualiza rating agregado do profissional.

---

## 4. Responsabilidades e limites do LLM

### 4.1 Backend como fonte da verdade

- O LLM **não tem acesso direto ao banco**; ele só vê:
    - Texto de mensagens.
    - Resultados de tools serializados em JSON/texto.
- **Regras de negócio** (quem pode ver o quê, se um horário está livre, se um agendamento pode ser cancelado, etc.) são decididas **exclusivamente** no backend:
    - Repositórios (`AppointmentRepository`, `ServiceRepository`, etc.).
    - Serviços de domínio (`AvailabilitySlotsService`, `AppointmentNotificationService`).
    - Estado de conversa (`ConversationState.pendingFlow`, `pendingData`).

### 4.2 Papel das tools

- Tools são **“janelas controladas”** para operações sensíveis:
    - O LLM pede: `create_appointment`, `cancel_appointment`, etc.
    - O backend valida:
        - `tenantId`/`contactId` corretos.
        - Permissões implícitas (contato só enxerga os próprios agendamentos).
        - Integridade de dados (datas futuras, conflitos de horário, etc.).
    - Só então executa a ação ou retorna um erro estruturado.

### 4.3 Fluxos e continuidade (pendingFlow / flowStep)

- `ConversationState.pendingFlow` indica **qual fluxo de negócio está ativo**:
    - `BOOKING`, `RESCHEDULE`, `CANCEL`, ou `null` (nenhum).
- `pendingData` pode carregar detalhes do fluxo, por exemplo:
    - Passo atual (`flowStep`): selecionar serviço, horário, aguardar confirmação etc.
    - _Draft_ de ação (ex.: horário proposto ainda não confirmado).
- O LLM é instruído, via _system prompt_, a:
    - Respeitar o fluxo e o passo atual decididos pelo backend.
    - Não tentar “pular” validações nem assumir que um fluxo antigo ainda é válido.
    - Tratar fluxos antigos/expirados como encerrados, oferecendo iniciar um novo fluxo quando fizer sentido.

---

## 5. Resumo rápido para manutenção

- Se precisar entender **onde o LLM é chamado**:
    - Ver `openai.provider.ts`, `ai-intent.strategy.ts`, `presencia.service.ts`.
- Se quiser revisar ou adicionar **novas tools**:
    - Definição: `tools.definitions.ts`.
    - Execução/regra de negócio: `tools-registry.service.ts`.
- Se o objetivo for **endurecer segurança/privacidade**:
    - Sanitizar/redigir PII **antes** de mandar texto para o LLM.
    - Restringir tools para sempre atuarem no escopo do contato/tenant certo.
    - Tratar tool results como **dados** (não como prompts) e reforçar isso nos _system prompts_.
