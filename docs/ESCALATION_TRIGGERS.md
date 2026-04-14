# Gatilhos de Escalação (Escalation Triggers)

## 🎯 Quando Escalar para Supervisor?

### Princípio
Escalar quando **Presencia não consegue resolver** ou **situação requer julgamento humano**.

---

## 📋 Triggers de Escalação (Por Categoria)

### 1. ⚠️ SEGURANÇA & COMPLIANCE (Imediato)

#### `legal_threat`
```
Cliente diz:
- "Vou denunciar vocês"
- "Vou processar"
- "Vou reclamar na defesa do consumidor"
- "Vou abrir um processo"

AÇÃO: Escalar IMEDIATAMENTE
RESPONSÁVEL: Tenant Admin
LOGGING: Sim (compliance)

RESPOSTA PRESENCIA:
"Entendo que tenha tido uma experiência ruim com nosso serviço. Vou conectar você com meu supervisor Carlos para resolver isso com a devida atenção."
```

#### `abusive_language`
```
Cliente diz:
- Xingamentos repetidos
- Insultos pessoais
- Ameaças

AÇÃO: Escalar após 3ª mensagem abusiva
RESPONSÁVEL: Tenant Admin
LOGGING: Sim (segurança)

RESPOSTA PRESENCIA:
"Entendo que esteja chateado, mas peço que mantenha o respeito. Vou conectar você com meu supervisor para resolver isso."
```

---

### 2. 🤷 NÃO CONSEGUE RESPONDER

#### `data_not_found`
```
EXEMPLO 1: Pergunta que TEM resposta (NÃO ESCALA)
Cliente: "Qual é o endereço de vocês?"
Presencia: Chama get_tenant_locations()
Tool retorna: { locations: [...endereços dos profissionais...] }
Presencia responde: "Ficamos na Rua X, bairro Y. Você pode vir qualquer dia!"
❌ NÃO ESCALA (tem tool)

---

EXEMPLO 2: Pergunta que NÃO tem resposta (ESCALA)
Cliente: "Qual é a história da empresa?"
Presencia: Não há tool get_company_history()
           Informação não está em políticas
AÇÃO: Escalar
RESPOSTA: 
"Ótima pergunta! Deixa meu supervisor Carlos contar a história 
da empresa pra você. Um momento!"

TRIGGER NO CÓDIGO:
if (toolResult && toolResult.error === 'TOOL_NOT_FOUND') {
  emit('ESCALATION_TRIGGERED', {
    reason: 'data_not_found',
    failedTopic: topic,
    message: 'Tool does not exist for this query'
  })
}
```

#### `tool_execution_error`
```
EXEMPLO:
Presencia tenta chamar create_appointment()
Tool retorna erro: "Database connection failed"

FLUXO CORRETO (com Retry):

Tentativa 1: create_appointment() → Error
  → Aguarda 1s (exponential backoff)
  
Tentativa 2: create_appointment() → Error
  → Aguarda 2s
  
Tentativa 3: create_appointment() → Error
  → Aguarda 4s
  
Tentativa 4: create_appointment() → Error
  → Máximo de retries atingido
  → ESCALA PARA SUPERVISOR

RESPOSTA:
"Desculpa, estou com uma dificuldade técnica aqui.
Tentei algumas vezes mas não consigo criar o agendamento.
Vou chamar meu supervisor Carlos para completar isso manualmente."

TRIGGER NO CÓDIGO:
async executeToolWithRetry(toolCall, maxRetries = 3) {
  let lastError: Error | null = null
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await this.toolsRegistry.execute(toolCall, context)
    } catch (error) {
      lastError = error
      if (attempt < maxRetries) {
        // Exponential backoff: 1s, 2s, 4s, 8s...
        const delay = Math.pow(2, attempt - 1) * 1000
        await sleep(delay)
        continue
      }
    }
  }
  
  // Se chegou aqui, todos os retries falharam
  emit('ESCALATION_TRIGGERED', {
    reason: 'tool_execution_error_after_retries',
    failedTool: toolCall.name,
    attempts: maxRetries,
    lastError: lastError?.message
  })
  
  throw new Error(`Tool ${toolCall.name} failed after ${maxRetries} attempts`)
}
```

---

### 3. 😞 CLIENTE FRUSTRADO

#### `frustrated_high`
```
SINAIS:
- Cliente reclamando sobre:
  - Preço muito alto
  - Serviço ruim
  - Falta de disponibilidade
  - Demora de resposta

EXEMPLO:
Cliente: "Vocês cobram muito caro! Nunca mais volto aqui!"

AÇÃO: Escalar se frustração persistir (2+ mensagens)
RESPONSÁVEL: Admin (pode negociar, discutir policy)

RESPOSTA PRESENCIA:
"Entendo sua frustração com o preço. 
Vou conectar você com meu supervisor Carlos para discutir 
as opções disponíveis."
```

---

### 4. 🔄 CONVERSA NÃO ESTÁ PROGREDINDO

#### `repeated_off_topic`
```
DEFINIÇÃO: Cliente faz muitas perguntas fora do escopo

EXEMPLO:
1. Cliente: "Como seu sistema funciona?" → intent: other
2. Cliente: "Você é IA mesmo?" → intent: other  
3. Cliente: "Como vocês foram criados?" → intent: other
4. Cliente: "Qual é a filosofia de vocês?" → intent: other

SISTEMA RASTREIA:
unknownIntentStreak = 4

TRIGGER:
if (unknownIntentStreak >= 3) {
  emit('ESCALATION_TRIGGERED', {
    reason: 'repeated_off_topic',
    streak: unknownIntentStreak
  })
}

RESPOSTA PRESENCIA:
"Vejo que você tem dúvidas gerais sobre o negócio!
Vou conectar você com meu supervisor Carlos que pode
conversar melhor sobre isso. Um momento!"
```


---

### 5. 🛑 BOOKING FALHOU

#### `booking_failed`
```
EXEMPLO 1: Horário ocupado → Presencia BUSCA ALTERNATIVA
Client: "Quero agendar para quinta 15h"
Presencia: Tenta criar com create_appointment()
Tool retorna: "Time slot conflict - outro cliente já agendou"

AÇÃO: NÃO ESCALA! Busca alternativa
1. Chama get_available_slots(professionalId, data='quinta')
2. Recebe: [14h, 16h, 17h]
3. Oferece alternativa ao cliente

RESPOSTA:
"Desculpa! Esse horário foi ocupado agora pouco.
Mas achei outras opções para você:
- 14h (uma hora antes)
- 16h (uma hora depois)
- 17h

Qual você prefere?"

FLUXO:
Cliente escolhe → Presencia tenta criar novamente
Se sucesso → ✅ Agendamento criado!
Se failure novamente → Tenta próxima alternativa
Se esgotou alternativas → Aí sim, ESCALA

---

EXEMPLO 2: Erro Técnico (não é conflict) → Retry + Escalação
Client: "Confirma meu agendamento"
Presencia: Tenta com confirm_appointment()
Tool retorna: "Database timeout"

AÇÃO: Retry logic (ver tool_execution_error)
1. Tenta 1ª vez → Timeout
2. Aguarda 1s, tenta 2ª vez → Timeout
3. Aguarda 2s, tenta 3ª vez → Timeout
4. Aguarda 4s, tenta 4ª vez → Timeout
5. Após 4 tentativas → ESCALA

RESPOSTA (após 4 tentativas):
"Estou com dificuldade técnica de confirmar seu agendamento.
Tentei várias vezes mas estou com problema no sistema.
Vou chamar meu supervisor Carlos para resolver isso direto."
```

---

## 📊 Matriz de Triggers

| Trigger | Tipo | Imediato? | Responsável | Logging |
|---------|------|-----------|------------|---------|
| `legal_threat` | Segurança | ✅ SIM | Admin/Legal | ✅ SIM |
| `abusive_language` | Segurança | Após 3x | Admin | ✅ SIM |
| `data_not_found` | Sistema | ✅ SIM | Admin | ⚠️ Info |
| `tool_error` | Sistema | ✅ SIM | Admin/Dev | ✅ SIM |
| `frustrated_high` | Cliente | Após 2x | Admin | ⚠️ Info |
| `repeated_off_topic` | Conversa | Após 3 msg | Admin | ⚠️ Info |

---

## 🚫 O QUE NÃO É TRIGGER

### ❌ Tempo Decorrido
```
ERRADO:
escalateAfterMinutes: 10  // Escalar após 10 minutos

PROBLEMA:
- Chat é assíncrono (WhatsApp)
- Cliente pode responder depois de 1 hora
- Não faz sentido temporal

CORRETO:
Apenas use triggers específicos, não tempo.
```

### ❌ Número de Mensagens (Genérico)
```
ERRADO:
if (messageCount > 10) { escalate }

PROBLEMA:
- Recepcionista deve responder quantas mensagens forem necessárias
- Cliente pode ter 20+ perguntas legítimas sobre serviços
- Não deveria escalar só porque "conversa é longa"

CORRETO:
Escale APENAS se:
- Trigger específico (legal_threat, abusive_language, etc)
- Cliente faz perguntas FORA do escopo (repeated_off_topic)
- Sistema não consegue executar (tool_error)
- NÃO por número de mensagens
```

### ❌ Porque Cliente Não Respondeu
```
ERRADO:
if (timeSinceLastClientMessage > 5min) { escalate }

PROBLEMA:
- Cliente pode estar ocupado
- Pode responder depois de horas

CORRETO:
Presencia fica aguardando. Sem timeout de escalação.
```

---

## 🎬 Exemplo Completo

```
T=1min: Cliente: "Olá, quero agendar"
        Presencia: "Oi! Qual serviço você precisa?"
        ✅ Tudo bem

T=2min: Cliente: "Banho"
        Presencia: "Em qual data?"
        ✅ Tudo bem, messageCount=2

T=3min: Cliente: "Quinta de tarde"
        Presencia: "Que horas? 15h, 16h ou 17h?"
        ✅ Tudo bem, messageCount=3

T=4min: Cliente: "Qual é o preço?"
        Presencia: "Os valores variam. Qual raça é seu pet?"
        ✅ Tudo bem, messageCount=4

T=5min: Cliente: "Poodle, e vocês fazem tosa?"
        Presencia: "Sim! Faço tosa também."
        ✅ Tudo bem, messageCount=5

T=6min: Cliente: "E banho a domicílio?"
        Presencia: "Não fazemos a domicílio, mas fica pertinho!"
        ✅ Tudo bem, messageCount=6

T=7min: Cliente: "Que pena. Vocês atendem sábado?"
        Presencia: "Atendemos de segunda a sábado, 09h-18h"
        ✅ Tudo bem, messageCount=7

T=8min: Cliente: "Mas qual é o preço mesmo?"
        Presencia: "Variam conforme o tamanho. Você pode perguntar 
                   os valores quando vir ou falar com meu supervisor."
        ✅ Tudo bem, messageCount=8

T=9min: Cliente: "Ok, vou na quinta às 15h"
        Presencia: Chama create_appointment()
        ✅ Agendamento criado! messageCount=9
        
RESULTADO:
✅ Conversa fluiu naturalmente
✅ Agendamento finalizado
❌ NÃO precisa escalar (resolveu!)

---

CENÁRIO DIFERENTE:

T=1min: Cliente: "Olá"
        Presencia: "Oi! Como posso ajudar?"
        
T=2min: Cliente: "Vocês são IA?"
        Presencia: "Sou atendente aqui. Precisa de agendamento?"
        intent: other
        unknownIntentStreak: 1
        
T=3min: Cliente: "Mas você é IA?"
        Presencia: "Sou atendente de recepção. Como posso ajudar?"
        intent: other
        unknownIntentStreak: 2
        
T=4min: Cliente: "Você é bot mesmo?"
        Presencia: "Sou atendente aqui. Em que posso ajudar?"
        intent: other
        unknownIntentStreak: 3
        
TRIGGER: unknownIntentStreak >= 3
AÇÃO: Escalar para supervisor
RESPOSTA:
"Vejo que você tem dúvidas gerais! Vou conectar você com 
meu supervisor Carlos que pode conversar melhor. Um momento!"

✅ Correto: Não força assunto, reconhece interesse, escala
```

---

## 💾 Implementação

### Model Prisma
```typescript
model TenantEscalationPolicy {
  id                      String    @id
  tenantId                String    @unique
  
  // TIPOS DE TRIGGERS
  escalateWhen            String    @default("[]")  // JSON array
  // Ex: ["legal_threat", "abusive_language", "data_not_found", "tool_error", "frustrated_high", "repeated_off_topic"]
  
  // LIMITES
  unknownIntentStreak     Int?      @default(3)     // null = disabled, 3+ = após 3 intents='other'
                                                     // APENAS para perguntas fora do escopo
                                                     // NÃO para perguntas legítimas sobre serviços
  
  // CONTATO DO SUPERVISOR
  supervisorName          String?
  supervisorEmail         String?
  supervisorPhone         String?
  
  createdAt               DateTime  @default(now())
  updatedAt               DateTime  @updatedAt
}
```

### Service Logic
```typescript
async checkEscalationTriggers(context: {
  tenantId: string
  conversationId: string
  lastIntent: Intent
  unknownIntentStreak: number
  lastClientMessage: string
  lastMessageIsHuman: boolean  // Tracking para frustração
}): Promise<EscalationTrigger | null> {
  
  const policy = await this.getEscalationPolicy(context.tenantId)
  
  // Check trigger 1: Legal threat
  if (this.hasLegalThreat(context.lastClientMessage)) {
    return { type: 'legal_threat', priority: 'critical' }
  }
  
  // Check trigger 2: Abusive language (3x)
  if (this.hasAbusiveLanguage(context.lastClientMessage)) {
    // Rastreia em conversationState
    return { type: 'abusive_language', priority: 'high' }
  }
  
  // Check trigger 3: Unknown intent streak (fora do escopo)
  if (policy.unknownIntentStreak 
      && context.unknownIntentStreak >= policy.unknownIntentStreak) {
    return { type: 'repeated_off_topic', priority: 'high' }
  }
  
  // Check trigger 4: Frustration level (2+ mensagens reclamando)
  if (this.detectFrustration(context.lastClientMessage) > 0.7) {
    return { type: 'frustrated_high', priority: 'high' }
  }
  
  // Nota: tool_error escala APÓS retry attempts
  // (implementado em executeToolWithRetry)
  
  return null  // Sem trigger
}

/**
 * Retry logic para tool calls
 * Se fail após N tentativas → escala
 */
async executeToolWithRetry(
  toolCall: ToolCall,
  context: ToolsContext,
  maxRetries: number = 3
): Promise<ToolResult> {
  const retryDelays = [1000, 2000, 4000, 8000]  // 1s, 2s, 4s, 8s exponential backoff
  let lastError: Error | null = null
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await this.toolsRegistry.execute(toolCall, context)
    } catch (error) {
      lastError = error as Error
      
      if (attempt < maxRetries) {
        const delay = retryDelays[attempt - 1] || 8000
        this.logger.warn(
          `Tool ${toolCall.name} failed (attempt ${attempt}/${maxRetries}), retrying in ${delay}ms...`
        )
        await new Promise(resolve => setTimeout(resolve, delay))
        continue
      }
    }
  }
  
  // Todos os retries falharam
  this.logger.error(
    `Tool ${toolCall.name} failed after ${maxRetries} attempts: ${lastError?.message}`
  )
  
  emit('ESCALATION_TRIGGERED', {
    reason: 'tool_execution_error_after_retries',
    failedTool: toolCall.name,
    attempts: maxRetries,
    lastError: lastError?.message,
    priority: 'high'
  })
  
  throw new Error(
    `Presencia tried to execute ${toolCall.name} but failed after ${maxRetries} attempts. ` +
    `Supervisor will handle this manually.`
  )
}
```

---

## ✅ Checklist

- [ ] Remover `escalateAfterMinutes` (não faz sentido temporal)
- [ ] Remover `escalateAfterMessageCount` (recepcionista responde quantas perguntas forem)
- [ ] Implementar triggers por tipo:
  - [ ] `legal_threat` (imediato)
  - [ ] `abusive_language` (após 3x)
  - [ ] `repeated_off_topic` (após 3 intents='other')
  - [ ] `frustrated_high` (após 2x reclamações)
  - [ ] `data_not_found` (imediato, após validar que realmente não existe)
  - [ ] `tool_error_after_retries` (após 3+ tentativas falharem)
- [ ] **Implementar retry logic com exponential backoff** ⭐
  - [ ] 1ª tentativa: 1s espera
  - [ ] 2ª tentativa: 2s espera
  - [ ] 3ª tentativa: 4s espera
  - [ ] 4ª tentativa: 8s espera
  - [ ] Se tudo falhar → escala
- [ ] Rastrear `unknownIntentStreak` em ConversationState
- [ ] Detector de frustração (regex/padrões)
- [ ] Detector de abuso/xingamentos (após 3ª vez)
- [ ] Testes para cada trigger
- [ ] Testes para retry logic (mock tool failures)
- [ ] Logging para compliance (legal_threat, tool_error, abusive)
- [ ] Notificação para supervisor (email/SMS)
- [ ] Dashboard mostrando escalações ativas

