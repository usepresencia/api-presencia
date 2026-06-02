# Arquitetura do Módulo Presencia

## 1. Como as Mensagens Chegam

### Fluxo de Entrada de Mensagens

```
WhatsApp Webhook → WhatsappWebhookController → Channel Provider → PresenciaService
```

#### 1.1 Webhook do WhatsApp (presentation/whatsapp-webhook.controller.ts:51-278)

- **POST `/webhook/whatsapp`**: Recebe eventos da Meta (WhatsApp Cloud API)
- **GET `/webhook/whatsapp`**: Verificação de webhook (handshake)

**Payload esperado do WhatsApp:**
```json
{
  "entry": [{
    "changes": [{
      "value": {
        "metadata": { "phone_number_id": "..." },
        "messages": [{
          "id": "...",
          "from": "5585987654321",
          "type": "text|image|audio",
          "text": { "body": "Olá, quero agendar" },
          "image": { "caption": "..." }
        }]
      }
    }]
  }]
}
```

#### 1.2 Deduplicação (whatsapp-webhook.controller.ts:62-74)

- Webhook pode ser reenviado pela Meta (retry)
- Sistema mantém `Set<externalId>` em memória com TTL de 1 hora
- Impede processamento duplicado

#### 1.3 Normalização (whatsapp-channel.provider.ts:53-87)

```typescript
parseIncoming(payload) → NormalizedIncomingMessage {
  tenantId: string          // De WhatsAppConnection
  clientIdentifier: string  // +5585987654321 (E.164)
  contentText: string       // Texto ou descrição da mídia
  channel: 'whatsapp'
  metadata: {
    externalId: string      // ID único do WhatsApp
    waId: string           // Original (sem +)
    messageType: string    // 'text' | 'image' | 'audio'
  }
}
```

#### 1.4 Rota Alternativa: Chat API (presentation/chat.controller.ts:126-193)

Para usuários logados (web/app):
- **POST `/conversation/message`**: Envia mensagem no canal 'app'
- Fluxo é o mesmo, mas com `autoReplyEnabled` checkado

---

## 2. Como Cadastra Contatos

### Fluxo de Cadastro (whatsapp-webhook.controller.ts:77-140)

```
Primeira mensagem recebida → normalizePhoneNumber → 
  ├─ Buscar contato por E.164
  ├─ Se não encontra, tentar formato antigo (compatibilidade)
  └─ Se não encontra, criar novo contato
```

#### 2.1 Normalização de Telefone

**Arquivo:** `src/shared/utils/phone-normalizer.util.ts`

- **Formato esperado**: E.164 com 9 para móvel brasileiro
  - Exemplo: `+55 (85) 9 8765-4321` → `+558598765432`
- **Compatibilidade**: Se número móvel já existe sem o 9, atualiza para novo formato
  - `+5585987654321` (com 9) vs `+558587654321` (sem 9)

#### 2.2 Criação de Contato (whatsapp-webhook.controller.ts:107-130)

```typescript
const contact = new Contact({
  tenantId,
  phoneE164,              // +558598765432
  source: 'whatsapp',     // Origem
  stage: 'new',           // Estágio inicial
  lastInboundAt: now,     // Controle de atividade
  lastMessageAt: now,
  lastOutboundAt: null
})
```

**Campos monitorados:**
- `lastInboundAt`: Última mensagem recebida do cliente
- `lastMessageAt`: Qualquer mensagem (entrada/saída)
- `lastOutboundAt`: Última resposta do Presencia

#### 2.3 Eventos Emitidos (whatsapp-webhook.controller.ts:132-140)

```typescript
if (isNewContact) {
  emit('CONTACT_CREATED', {
    contactId,
    phoneE164,
    source: 'whatsapp',
    occurredAt: now
  })
}
```

**Listener**: `src/presencia/application/events/contact-lifecycle.listener.ts`
- Pode atualizar comportamento, enviar bem-vindo, etc.

---

## 3. Corpo da Mensagem do WhatsApp

### Estrutura de Armazenamento (Message Model - Prisma)

```prisma
model Message {
  id              String
  conversationId  String
  sender          'client' | 'professional' | 'presencia'
  channel         'whatsapp' | 'app' | 'email' | 'sms'
  contentText     String?
  contentImageUrl String?
  contentAudioUrl String?
  metadata        Json?          // Flexível para extensão
  createdAt       DateTime
}
```

### Normalização de Conteúdo (whatsapp-channel.provider.ts:74-79)

```typescript
const contentText = 
  msg.text?.body 
  ?? msg.image?.caption 
  ?? (msg.type === 'text' ? '' : `[${msg.type}]`)

// Exemplos:
// - msg.text.body: "Olá, quero agendar"
// - msg.image.caption: "Veja minha foto"
// - msg.audio: "[audio]"
// - msg.video: "[video]"
```

### Salvar Mensagem (whatsapp-webhook.controller.ts:213-228)

```typescript
const clientMsg = await messageRepo.create(conversation.id, {
  sender: 'client',
  channel: 'whatsapp',
  contentText,  // Normalizado
  metadata: {
    externalId: msg.id,           // ID único WhatsApp
    waId: msg.from,               // Número original
    messageType: msg.type,        // 'text', 'image', 'audio'
  }
})
```

### Segurança (presencia.service.ts:24-25, 428)

```typescript
// Redação de PII (email, telefone, CPF, etc)
const safeContent = redactTextPII(contentText)

// Exemplo:
// Input: "Olá João, meu CPF é 123.456.789-00"
// Output: "Olá João, meu [CPF redacted]"
```

---

## 4. Como Dispara Eventos

### Sistema de Eventos (Domain-Driven)

**Arquivo principal**: `src/presencia/domain/domain-event.types.ts`

```typescript
type IDomainEvent = 
  | { type: 'CONTACT_CREATED', contactId, phoneE164, source }
  | { type: 'MESSAGE_INBOUND', contactId, conversationId, contentLength, channel }
  | { type: 'MESSAGE_OUTBOUND_AI', contactId, conversationId, intent, contentLength }
  | { type: 'APPOINTMENT_CREATED', contactId, appointmentId, dateTime }
  | { type: 'APPOINTMENT_CONFIRMED', contactId, appointmentId, dateTime }
  | { type: 'APPOINTMENT_CANCELLED', contactId, appointmentId, cancellationReason }
  | { type: 'APPOINTMENT_RESCHEDULED', appointmentId, previousDateTime, newDateTime }
  | { type: 'FLOW_ABANDONED', conversationId, flow, reason }
  | { type: 'FLOW_COMPLETED', conversationId, flow }
```

### Emissão de Eventos (domain-event-emitter.service.ts:9-17)

```typescript
@Injectable()
export class DomainEventEmitterService {
  emit(event: IDomainEvent): void {
    this.eventEmitter.emit(DOMAIN_EVENT_TOPIC, event)
  }
}
```

### Onde São Disparados

1. **WhatsappWebhookController** (lines 132-140, 220-228, 262-270)
   - `CONTACT_CREATED`
   - `MESSAGE_INBOUND`
   - `MESSAGE_OUTBOUND_AI`

2. **ChatController** (lines 141-152, 181-189, 215-226, 270-278)
   - `MESSAGE_INBOUND`
   - `MESSAGE_OUTBOUND_AI`

3. **PresenciaService** (lines 98-106, 273-285)
   - `MESSAGE_OUTBOUND_AI` (bloqueado por guard)
   - `FLOW_ABANDONED`

4. **ToolsRegistryService** (lines 309-317, 358-366, 406-414, 466-474)
   - `APPOINTMENT_CREATED`
   - `APPOINTMENT_CONFIRMED`
   - `APPOINTMENT_CANCELLED`
   - `APPOINTMENT_RESCHEDULED`
   - `FLOW_COMPLETED`

### Listeners (Observadores)

**Exemplo**: `src/presencia/application/events/contact-lifecycle.listener.ts`

```typescript
@OnEvent('DOMAIN_EVENT_TOPIC')
async handleContactCreated(event: IDomainEvent) {
  if (event.type === 'CONTACT_CREATED') {
    // Lógica de boas-vindas, scoring inicial, etc.
  }
}
```

---

## 5. Como Melhorar a Arquitetura de Prompt para Não Alucinar

### 5.1 Problemas Atuais

**Alucinar = LLM inventar informações não presentes nas ferramentas**

Exemplo:
```
Usuário: "Quero um horário com João na quarta"
IA: "Agendei um horário para você com João às 14h na quarta"
❌ Mas Joan NÃO tinha esse horário disponível
```

### 5.2 Mecanismos de Controle de Alucinação

#### A. Fonte da Verdade Explícita no Prompt

**Arquivo**: `presencia.service.ts:324-396` (buildSystemPrompt)

**Adição recomendada**:

```typescript
parts.push(`
FONTE DA VERDADE (Use APENAS estes dados):
- Horários disponíveis: Use APENAS resultados da tool 'get_available_slots'
- Agendamentos do cliente: Use APENAS 'list_appointments'
- Profissionais: Use APENAS 'get_professional_profile'
- Serviços: Use APENAS 'list_services'

PROIBIDO:
- Inventar horários não retornados pela tool
- Assumir disponibilidade sem chamar get_available_slots
- Usar conhecimento geral (ex: "João nunca trabalha segunda")
- Alterar dados das tools (ex: mudar horário retornado)
`)
```

#### B. Validação Pós-resposta (Post-Guard)

**Arquivo**: `presencia.service.ts:226-247`

Usar `ContentPostGuardService` para validar respostas:

```typescript
const postGuardResult = this.contentPostGuard.validateLLMResponse(
  { tenantId, channel, intent },
  safeResponseContent,
  guardPolicy
)

// Se detecta alucinação (ex: hora inventada):
if (postGuardResult.category === 'hallucination') {
  return getGuardRefusalMessage('hallucination')
}
```

**Implementar**: Padrões regex para detectar:
- Horários não retornados pelas tools
- Nomes de profissionais não listados
- Datas impossíveis (futuro distante, passado)

#### C. Segurança no Histórico

**Arquivo**: `presencia.service.ts:399-439` (historyToChatMessages)

**Problema**: Se histórico contém uma mentira anterior, LLM repete

**Solução**:
```typescript
private historyToChatMessages(history, level) {
  return history.map(m => {
    // 1. Redatar PII
    const content = redactTextPII(m.contentText)
    
    // 2. NOVO: Validar se resposta anterior contradiz ferramentas
    if (m.sender === 'presencia' && m.contentText.includes('agend')) {
      // Verificar contra base de dados se a promessa foi cumprida
      // Se não, marcar como "Resposta anterior retirada - desconsidere"
    }
    
    return { role: m.sender === 'client' ? 'user' : 'assistant', content }
  })
}
```

#### D. Limitar Tipos de Respostas (Intent-Based)

**Arquivo**: `presencia.service.ts:161`

```typescript
const mode = profile.intentModes[intent]
// Novo: Definir "response_type" por intent

const responseRules = {
  'booking': 'MUST call create_appointment or ask for more info. Do not assume.',
  'inquiry': 'Answer based on tool results. Do not extrapolate.',
  'reschedule': 'MUST call reschedule_appointment or explain why not possible.',
}
```

#### E. Contar Tool Calls para Evitar Loops

**Arquivo**: `presencia.service.ts:33, 175-222`

```typescript
const MAX_TOOL_ITERATIONS = 5  // ✅ Já existe

// Adicionar:
const TOOL_CALL_BUDGET_BY_INTENT = {
  'booking': 3,      // Max 3 chamadas
  'inquiry': 2,      // Max 2 chamadas
  'confirmation': 1  // Direto, sem ferramentas
}
```

### 5.3 Exemplo de Reforço de Segurança

**Novo guard para alucinação detectada**:

```typescript
class HallucinationDetectionGuard {
  
  detectHallucination(response: string, toolResults: ToolResult[]): boolean {
    // Extrair afirmações de fatos da resposta
    const claims = this.extractClaims(response)
    
    // Validar contra ferramenta
    for (const claim of claims) {
      // Ex: "agendamento para 14h" vs resultado de get_available_slots
      if (!this.matchesToolResult(claim, toolResults)) {
        return true // Possível alucinação
      }
    }
    
    return false
  }
  
  private extractClaims(text: string) {
    // Padrões como: "agendei", "reservei", "existe", "tem"
    // seguido de horário/nome/data
    return [...]
  }
  
  private matchesToolResult(claim, toolResults) {
    // Comparar claim com resultado real das tools
    return toolResults.some(r => r.content.includes(claim))
  }
}
```

---

## 6. Qual é a Fonte da Verdade para Presencia?

### Hierarquia de Verdade

```
┌─────────────────────────────────────────┐
│ 1️⃣ PRISMA (Database)                     │
│ ├─ appointments, contacts, services    │
│ ├─ AssistantProfile (personality)      │
│ ├─ ConversationState                   │
│ └─ FONTE DEFINITIVA                    │
└─────────────────────────────────────────┘
           ↓ (read via tools)
┌─────────────────────────────────────────┐
│ 2️⃣ Tool Results (JSON)                   │
│ ├─ list_services                       │
│ ├─ get_available_slots                 │
│ ├─ list_appointments                   │
│ └─ Cópia congelada da verdade          │
└─────────────────────────────────────────┘
           ↓ (serialized)
┌─────────────────────────────────────────┐
│ 3️⃣ Chat History / Contexto LLM          │
│ ├─ Histórico de mensagens              │
│ ├─ Resultados das tools passadas       │
│ └─ Cache de contexto                   │
└─────────────────────────────────────────┘
           ↓ (processed by)
┌─────────────────────────────────────────┐
│ 4️⃣ LLM Response                          │
│ ├─ Processamento de contexto            │
│ ├─ Geração de texto                     │
│ └─ ⚠️ PODE ALUCINAR                     │
└─────────────────────────────────────────┘
```

### Fluxo de Confiabilidade (presencia.service.ts)

```typescript
processMessage(params) {
  // 1. Validação pré-LLM (Guard)
  const preGuardDecision = this.contentGuard.evaluateUserRequest()
  if (preGuardDecision.decision === 'deny') {
    return refusal  // ✅ Resposta confiável
  }
  
  // 2. Buscar dados de VERDADE
  const history = await messageRepo.findManyByConversationId()
  const profile = await personalityResolver.getActiveProfile()
  const convState = await conversationStateRepo.findByConversationId()
  
  // 3. Preparar contexto (Tool Results como JSON)
  const toolsContext = { tenantId, contactId, conversationId }
  const chatMessages = history  // Dados históricos confiáveis
  
  // 4. Chamar LLM com verdade como contexto
  const response = await aiProvider.chat({
    messages: chatMessages,
    tools: toolDefinitions,  // ✅ LLM tem acesso a tools, não memoriza
    systemPrompt            // ✅ Reforça regras
  })
  
  // 5. Executar tools (retorna dados ATUALIZADOS de DB)
  for (const toolCall of response.toolCalls) {
    const result = await toolsRegistry.execute(toolCall)
    // result vem diretamente de: serviceRepo.findMany(), appointmentRepo.findById(), etc
  }
  
  // 6. Validação pós-LLM (Guard)
  const postGuardResult = this.contentPostGuard.validateLLMResponse()
  if (!postGuardResult.ok) {
    return refusal  // ✅ Resposta censurada
  }
  
  return finalContent  // ✅ Resposta confiável + contexto + ferramentas
}
```

### Dados que NÃO são Fonte da Verdade

❌ **Não confiar em**:
- Conhecimento prévio do LLM (treinamento)
- Suposições do contexto
- Histórico de chat sem validação
- Informações "lembradas" de conversas passadas

### Garantias Implementadas

| Guarantee | Implementação | Arquivo |
|-----------|---------------|---------|
| **Contatos únicos por tenant** | `tenantId_phoneE164` unique constraint | Prisma |
| **Agendamentos não conflitam** | `P2002` error handling, retry logic | tools-registry:325 |
| **Histórico imutável** | Apenas append, nunca update | message.repository |
| **Conversações isoladas** | `TenantIsolationGuard` em todas as rotas | chat.controller:39 |
| **Tools retornam dados atuais** | Cada execução consulta DB | tools-registry:91-220 |
| **Respostas redatadas** | PII removal antes de enviar | presencia.service:224 |

---

## Resumo da Arquitetura

```
┌─────────────────────────────────────────┐
│         INGRESSO DE MENSAGENS            │
├─────────────────────────────────────────┤
│ WhatsApp Webhook → Parser → Normalizer  │
│    ↓                                    │
│ Verificar/Criar Contato                 │
│ Verificar/Criar Conversation            │
│ Salvar Message (client)                 │
│ Emitir: CONTACT_CREATED, MESSAGE_INBOUND│
└─────────────────────────────────────────┘
            ↓ (if autoReplyEnabled)
┌─────────────────────────────────────────┐
│       PROCESSAMENTO COM PRESENCIA        │
├─────────────────────────────────────────┤
│ 1. ContentGuard (pre-prompt blocking)   │
│ 2. Load: Profile, Intent, ConvState    │
│ 3. Build System Prompt (regras + dados) │
│ 4. Call LLM with Tools                  │
│ 5. Loop: Tool Calls → Results           │
│ 6. ContentPostGuard (halucination check)│
│ 7. Redact PII                           │
│ 8. Save Message (presencia)             │
│ 9. Emit: MESSAGE_OUTBOUND_AI            │
└─────────────────────────────────────────┘
            ↓ (if whatsapp channel)
┌─────────────────────────────────────────┐
│         SAÍDA PARA WHATSAPP              │
├─────────────────────────────────────────┤
│ Split em partes (se > 1000 chars)       │
│ Send via Meta Cloud API                 │
│ Update Contact (lastOutboundAt)         │
└─────────────────────────────────────────┘
```

---

## Próximos Passos Recomendados

1. **Reforçar Anti-Alucinação**
   - [ ] Implementar `HallucinationDetectionGuard`
   - [ ] Adicionar validação de horários inventados
   - [ ] Criar testes com respostas adversárias

2. **Melhorar Intent Detection**
   - [ ] Aumentar acurácia com fine-tuning
   - [ ] Adicionar novos intents (complaint, inquiry_schedule, etc)
   - [ ] Implementar feedback loop

3. **Observabilidade**
   - [ ] Aumentar logging de tool results vs response
   - [ ] Adicionar métricas de alucinação por intent
   - [ ] Dashboard de confiabilidade

4. **Escalabilidade**
   - [ ] Cache de tool results (para conversas longas)
   - [ ] Otimizar histórico (resumir após N mensagens)
   - [ ] Implementar rate limiting por tenant
