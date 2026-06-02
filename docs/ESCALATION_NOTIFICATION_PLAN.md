# Plano: Sistema de Notificação de Escalação

## 🎯 Objetivo

Quando Presencia precisa escalar, notificar o admin (supervisor) automaticamente via WhatsApp com:
- ✅ Contexto completo da conversa
- ✅ Motivo específico da escalação
- ✅ Template apropriado para o tipo de escalação
- ✅ Link para continuar a conversa

---

## 🏗️ Arquitetura

```
┌─────────────────────────────────┐
│   PresenciaService              │
│   (processando mensagem)        │
└────────────┬────────────────────┘
             │ if (escalation_needed)
             ↓
┌─────────────────────────────────┐
│  DomainEventEmitter             │
│  emit('ESCALATION_TRIGGERED')   │
└────────────┬────────────────────┘
             │
             ↓
┌─────────────────────────────────┐
│  EscalationNotificationListener  │
│  (event listener)               │
└────────────┬────────────────────┘
             │
             ├─ Determina trigger type
             ├─ Busca template apropriado
             ├─ Prepara contexto
             └─ Chama sendEscalationNotification()
             
             ↓
┌─────────────────────────────────┐
│  EscalationTemplateService      │
│  (templates por trigger)        │
└────────────┬────────────────────┘
             │
             ↓
┌─────────────────────────────────┐
│  WhatsAppChannelProvider        │
│  sendMessage({                  │
│    tenantId,                    │
│    clientIdentifier: admin#,    │
│    content: templateRendered    │
│  })                             │
└────────────┬────────────────────┘
             │
             ↓
┌─────────────────────────────────┐
│  Meta Cloud API                 │
│  Mensagem enviada no WhatsApp   │
│  do admin                       │
└─────────────────────────────────┘
```

---

## 📋 Event: ESCALATION_TRIGGERED

### Tipo de Evento

```typescript
// src/presencia/domain/domain-event.types.ts

interface EscalationTriggeredEvent extends IDomainEvent {
  type: 'ESCALATION_TRIGGERED'
  tenantId: string
  conversationId: string
  contactId?: string
  occurredAt: Date
  source: 'PRESENCIA'
  payload: {
    reason: 'legal_threat' | 'abusive_language' | 'repeated_off_topic' | 
            'frustrated_high' | 'data_not_found' | 'tool_execution_error_after_retries'
    priority: 'critical' | 'high' | 'medium'
    context: {
      lastClientMessage: string
      attemptedAction?: string  // "create_appointment", etc
      error?: string            // Se erro técnico
      toolName?: string         // Qual tool falhou
      retryAttempts?: number    // Quantas tentativas
    }
  }
}
```

---

## 📝 Templates de Escalação

### 1. Legal Threat (CRITICAL)

**Template ID**: `escalation_legal_threat`

```
Destinatário: Admin WhatsApp
Formato: WhatsApp Message

═══════════════════════════════════════════
🚨 ESCALAÇÃO CRÍTICA - AMEAÇA LEGAL
═══════════════════════════════════════════

⏰ Quando: [data/hora]
👤 Cliente: [nome] ([telefone])
💬 Disse: "{lastClientMessage}"

🎯 Motivo: Legal threat detectada

🔗 Conversa: [link_para_continuar]

⚠️ AÇÃO RECOMENDADA:
→ Responder com urgência
→ Documentar para compliance
→ Considerar transferir para equipe legal

📊 ID Escalação: [escalation_id]
═══════════════════════════════════════════
```

---

### 2. Abusive Language (HIGH)

**Template ID**: `escalation_abusive_language`

```
🚨 ESCALAÇÃO - LINGUAGEM ABUSIVA

👤 Cliente: [nome]
💬 Disse: "{lastClientMessage}"

⏰ Contagem: 3ª mensagem abusiva nesta conversa

🔗 Conversa: [link_para_continuar]

⚠️ AÇÃO RECOMENDADA:
→ Responder com empatia
→ Estabelecer limites de respeito
→ Oferecer soluções
```

---

### 3. Repeated Off-Topic (HIGH)

**Template ID**: `escalation_repeated_off_topic`

```
❓ ESCALAÇÃO - FORA DO ESCOPO

👤 Cliente: [nome]
🔢 Mensagens off-topic: 3+

Exemplos:
• "{message1}"
• "{message2}"
• "{message3}"

🔗 Conversa: [link_para_continuar]

💡 CONTEXTO:
Cliente parece interessado em conversa geral,
não especificamente em agendamentos.

⚠️ AÇÃO RECOMENDADA:
→ Conversar sobre empresa/serviços
→ Se persistir, oferecer contato oficial
```

---

### 4. Tool Execution Error After Retries (HIGH)

**Template ID**: `escalation_tool_error`

```
⚠️ ESCALAÇÃO - ERRO TÉCNICO

👤 Cliente: [nome]
🎯 Ação tentada: [action] (ex: create_appointment)

❌ Erro técnico após [N] tentativas:
"[error_message]"

⏰ Última tentativa: [timestamp]

🔗 Conversa: [link_para_continuar]

⚠️ AÇÃO RECOMENDADA:
→ Verificar status do sistema
→ Tentar criar agendamento manualmente
→ Atualizar cliente sobre resolução

📊 Detalhes técnicos:
Tool: [tool_name]
Retries: [N]
```

---

### 5. Frustrated High (MEDIUM)

**Template ID**: `escalation_frustrated_high`

```
😞 ESCALAÇÃO - CLIENTE FRUSTRADO

👤 Cliente: [nome]
📍 Reclamação: [topic]

Últimas mensagens:
• "{message1}"
• "{message2}"

🔗 Conversa: [link_para_continuar]

💡 CONTEXTO:
Cliente está insatisfeito com:
- [reason]

⚠️ AÇÃO RECOMENDADA:
→ Reconhecer frustração com empatia
→ Oferecer soluções específicas
→ Se for sobre preço/política: negociar se possível
```

---

### 6. Data Not Found (MEDIUM)

**Template ID**: `escalation_data_not_found`

```
❓ ESCALAÇÃO - INFORMAÇÃO NÃO ENCONTRADA

👤 Cliente: [nome]
❓ Perguntou sobre: [topic]

Exemplo: "{lastClientMessage}"

🔗 Conversa: [link_para_continuar]

💡 CONTEXTO:
Presencia não conseguiu encontrar informação
e não há tool disponível.

⚠️ AÇÃO RECOMENDADA:
→ Fornecer informação ao cliente
→ Atualizar sistema se faltando dados
```

---

## 🎛️ Serviço de Implementação

### EscalationNotificationService

```typescript
// src/presencia/application/escalation/escalation-notification.service.ts

@Injectable()
export class EscalationNotificationService {
  constructor(
    private readonly escalationTemplateService: EscalationTemplateService,
    private readonly channelRegistry: ChannelProviderRegistry,
    private readonly conversationRepo: IConversationRepository,
    private readonly logger: Logger
  ) {}

  async notifyEscalation(event: EscalationTriggeredEvent): Promise<void> {
    try {
      // 1. Buscar dados do tenant
      const tenantPolicies = await this.getTenantPolicies(event.tenantId)
      const adminPhone = tenantPolicies.escalation.supervisorPhone
      const adminName = tenantPolicies.escalation.supervisorName

      if (!adminPhone) {
        this.logger.warn(
          `Escalation ${event.payload.reason} mas admin phone não configurado`
        )
        return
      }

      // 2. Buscar contexto da conversa
      const conversation = await this.conversationRepo.findById(
        event.conversationId
      )
      const recentMessages = await this.messageRepo.findManyByConversationId(
        event.conversationId,
        { limit: 5 }
      )

      // 3. Preparar contexto
      const context = {
        clientName: conversation?.contact?.name || 'Cliente',
        clientPhone: event.payload.context?.phoneNumber,
        lastClientMessage: event.payload.context?.lastClientMessage,
        attemptedAction: event.payload.context?.attemptedAction,
        error: event.payload.context?.error,
        toolName: event.payload.context?.toolName,
        retryAttempts: event.payload.context?.retryAttempts,
        recentMessages: recentMessages.slice(-3),
        conversationLink: `${process.env.APP_URL}/conversations/${event.conversationId}`,
        escalationId: event.id,
        timestamp: event.occurredAt.toLocaleString('pt-BR')
      }

      // 4. Render template apropriado
      const templateId = this.getTemplateIdForReason(event.payload.reason)
      const messageContent = await this.escalationTemplateService.render(
        templateId,
        context
      )

      // 5. Enviar via WhatsApp para admin
      const whatsappProvider = this.channelRegistry.get('whatsapp')
      if (!whatsappProvider) {
        throw new Error('WhatsApp provider not available')
      }

      await whatsappProvider.sendMessage({
        tenantId: event.tenantId,
        clientIdentifier: adminPhone,
        content: messageContent
      })

      this.logger.log(
        `Escalation notified to admin: ${event.payload.reason}`
      )

    } catch (error) {
      this.logger.error(
        `Failed to notify escalation: ${error instanceof Error ? error.message : String(error)}`
      )
      // Não lancar erro - sistema continua mesmo se notificação falhar
    }
  }

  private getTemplateIdForReason(
    reason: string
  ): string {
    const templateMap: Record<string, string> = {
      'legal_threat': 'escalation_legal_threat',
      'abusive_language': 'escalation_abusive_language',
      'repeated_off_topic': 'escalation_repeated_off_topic',
      'tool_execution_error_after_retries': 'escalation_tool_error',
      'frustrated_high': 'escalation_frustrated_high',
      'data_not_found': 'escalation_data_not_found'
    }
    return templateMap[reason] || 'escalation_generic'
  }
}
```

### EscalationTemplateService

```typescript
// src/presencia/application/escalation/escalation-template.service.ts

@Injectable()
export class EscalationTemplateService {
  constructor(
    private readonly logger: Logger
  ) {}

  async render(templateId: string, context: Record<string, any>): Promise<string> {
    const templates: Record<string, (ctx: Record<string, any>) => string> = {
      'escalation_legal_threat': this.renderLegalThreat,
      'escalation_abusive_language': this.renderAbusiveLanguage,
      'escalation_repeated_off_topic': this.renderOffTopic,
      'escalation_tool_error': this.renderToolError,
      'escalation_frustrated_high': this.renderFrustrated,
      'escalation_data_not_found': this.renderDataNotFound,
      'escalation_generic': this.renderGeneric
    }

    const renderer = templates[templateId]
    if (!renderer) {
      this.logger.error(`Template not found: ${templateId}`)
      return this.renderGeneric(context)
    }

    return renderer.call(this, context)
  }

  private renderLegalThreat(ctx: Record<string, any>): string {
    return `
🚨 ESCALAÇÃO CRÍTICA - AMEAÇA LEGAL

⏰ ${ctx.timestamp}
👤 Cliente: ${ctx.clientName} (${ctx.clientPhone})

💬 Disse: "${ctx.lastClientMessage}"

🔗 Conversa: ${ctx.conversationLink}

⚠️ AÇÃO IMEDIATA RECOMENDADA:
→ Responder com urgência
→ Documentar para compliance
→ Considerar equipe legal se necessário

📊 ID: ${ctx.escalationId}
    `.trim()
  }

  private renderAbusiveLanguage(ctx: Record<string, any>): string {
    return `
🚨 ESCALAÇÃO - LINGUAGEM ABUSIVA

👤 ${ctx.clientName}
💬 "${ctx.lastClientMessage}"

🔗 ${ctx.conversationLink}

⚠️ Recomendações:
→ Responder com empatia
→ Estabelecer limites de respeito
    `.trim()
  }

  private renderOffTopic(ctx: Record<string, any>): string {
    // ... similar pattern
  }

  private renderToolError(ctx: Record<string, any>): string {
    return `
⚠️ ERRO TÉCNICO

👤 ${ctx.clientName}
🎯 Ação: ${ctx.attemptedAction}
❌ Erro: ${ctx.error}

Tentativas: ${ctx.retryAttempts}

🔗 ${ctx.conversationLink}

⚠️ Verificar:
→ Status do sistema
→ Criar agendamento manualmente
    `.trim()
  }

  private renderFrustrated(ctx: Record<string, any>): string {
    // ... similar pattern
  }

  private renderDataNotFound(ctx: Record<string, any>): string {
    // ... similar pattern
  }

  private renderGeneric(ctx: Record<string, any>): string {
    return `
Escalação: ${ctx.lastClientMessage}
Conversa: ${ctx.conversationLink}
    `.trim()
  }
}
```

---

## 👂 Event Listener

```typescript
// src/presencia/application/escalation/escalation-notification.listener.ts

@Injectable()
export class EscalationNotificationListener {
  constructor(
    private readonly escalationNotificationService: EscalationNotificationService
  ) {}

  @OnEvent(DOMAIN_EVENT_TOPIC)
  async handleEscalationTriggered(event: IDomainEvent): Promise<void> {
    if (event.type !== 'ESCALATION_TRIGGERED') {
      return
    }

    // Executar de forma assíncrona (não bloqueia conversa)
    setImmediate(() => {
      this.escalationNotificationService
        .notifyEscalation(event as EscalationTriggeredEvent)
        .catch(error => {
          console.error('Error notifying escalation:', error)
        })
    })
  }
}
```

---

## 📊 Banco de Dados (Log de Escalações)

```prisma
model EscalationLog {
  id                    String    @id @default(cuid())
  tenantId              String
  conversationId        String
  contactId             String?
  
  reason                String    // legal_threat, abusive_language, etc
  priority              String    // critical, high, medium
  
  lastClientMessage     String?
  context               Json      // Contexto completo
  
  notificationSent      Boolean   @default(false)
  notificationTimestamp DateTime?
  notificationStatus    String?   // success, failed, pending
  
  supervisorPhone       String?   // Admin que foi notificado
  supervisorName        String?
  
  resolutionStatus      String?   // pending, in_progress, resolved
  resolutionNotes       String?
  
  createdAt             DateTime  @default(now())
  updatedAt             DateTime  @updatedAt
  
  tenant                Tenant    @relation(fields: [tenantId], references: [id])
  
  @@index([tenantId])
  @@index([conversationId])
  @@index([reason])
  @@index([priority])
}
```

---

## 🔄 Fluxo Completo Exemplo

```
1. PRESENCIA DETECTA ESCALAÇÃO
   └─ Cliente: "Vou denunciar vocês pra OAB!"
   └─ PresenciaService identifica: legal_threat
   
2. EMITE EVENTO
   └─ emit('ESCALATION_TRIGGERED', {
        reason: 'legal_threat',
        priority: 'critical',
        context: {...}
      })

3. EVENT LISTENER RECEBE
   └─ EscalationNotificationListener.handleEscalationTriggered()

4. PREPARA CONTEXTO
   └─ Busca dados da conversa
   └─ Busca telefone do admin
   └─ Monta contexto com últimas mensagens

5. RENDERIZA TEMPLATE
   └─ EscalationTemplateService.render('escalation_legal_threat', context)
   └─ Retorna: "🚨 ESCALAÇÃO CRÍTICA - AMEAÇA LEGAL..."

6. ENVIA VIA WHATSAPP
   └─ WhatsAppChannelProvider.sendMessage({
        clientIdentifier: admin_phone,
        content: rendered_template
      })

7. SALVA LOG
   └─ EscalationLog criado com status='notificationSent'

8. ADMIN RECEBE NOTIFICAÇÃO
   └─ WhatsApp: "🚨 ESCALAÇÃO CRÍTICA - AMEAÇA LEGAL..."
   └─ Admin clica link → Abre conversa
   └─ Admin continua conversa manualmente
```

---

## ✅ Checklist de Implementação

- [ ] Definir `EscalationTriggeredEvent` em domain-event.types.ts
- [ ] Criar `EscalationNotificationService`
- [ ] Criar `EscalationTemplateService` com todos os 6 templates
- [ ] Criar `EscalationNotificationListener`
- [ ] Criar migration Prisma para `EscalationLog`
- [ ] Registrar listener no module
- [ ] Testar: legal_threat → notificação enviada
- [ ] Testar: abusive_language (3x) → notificação enviada
- [ ] Testar: repeated_off_topic (3x) → notificação enviada
- [ ] Testar: tool error (4 retries) → notificação enviada
- [ ] Adicionar link conversacional nos templates
- [ ] Dashboard para ver logs de escalações
- [ ] Métricas: escalações por tipo, tempo de resolução

---

## 🔗 Integração com PresenciaService

```typescript
// Em presencia.service.ts, quando detectar escalação:

if (shouldEscalate) {
  const escalationEvent = {
    type: 'ESCALATION_TRIGGERED',
    tenantId,
    conversationId,
    contactId,
    occurredAt: new Date(),
    source: 'PRESENCIA',
    payload: {
      reason: 'legal_threat',  // ou outro reason
      priority: 'critical',     // ou high/medium
      context: {
        lastClientMessage: contentText,
        attemptedAction: 'create_appointment',
        error: error?.message,
        toolName: 'create_appointment',
        retryAttempts: 3
      }
    }
  }
  
  this.domainEventEmitter.emit(escalationEvent)
}
```

