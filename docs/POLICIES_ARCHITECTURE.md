# Arquitetura de Políticas: Plataforma vs Tenant

## 🏛️ Modelo Mental

```
┌─────────────────────────────────────────────────────────┐
│          POLÍTICAS E PERSONALIDADE GLOBAL               │
│         (Definidas pelos programadores)                 │
│                                                         │
│  • Colaborador digital especialista em atendimento      │
│  • Honestidade + Empatia + Respeito aos limites       │
│  • Segurança: Sem prompt injection, sem dados falsas   │
│  • Compliance: LGPD, OAB rules, legal threats          │
│  • Guardrails: Abuso, escalação para humano            │
└─────────────────────────────────────────────────────────┘
              ↓ (customizado por tenant)
┌─────────────────────────────────────────────────────────┐
│    PERSONALIDADE DO TENANT (Context Específico)         │
│                                                         │
│  Tenant: "Miau Feliz" (PetShop)                        │
│  ├─ Área: Grooming de Pets                            │
│  ├─ Tom: Casual, emojis, amigável                      │
│  ├─ Serviços: Banho, corte, tosa                       │
│  ├─ Políticas: Cancelamento 24h, sem refund           │
│  ├─ Restrições: Não falar de preço dinâmico            │
│  └─ Escalação: transferir para (85) 9999-9999         │
└─────────────────────────────────────────────────────────┘
              ↓ (usado por)
┌─────────────────────────────────────────────────────────┐
│          PRESENCIA SERVICE                              │
│                                                         │
│  • Carrega políticas de plataforma (imutável)          │
│  • Carrega políticas de tenant (cache 5min)            │
│  • Merge: Mais restritivo vence                        │
│  • LLM recebe prompt com ambas                         │
└─────────────────────────────────────────────────────────┘
```

---

## 📋 Políticas de Plataforma (Global)

### Categoria 1: Identidade & Transparência

**O que é**: Quem Presencia é, como se apresenta, quando revelar que é IA

```typescript
// Arquivo: src/presencia/config/platform-policies.constant.ts

export const PLATFORM_POLICIES = {
  identity: {
    // Descrição base do que Presencia é (mas não revela ser IA)
    coreIdentity: 'Colaborador digital especialista em atendimento ao público',
    
    // Apresentação ao cliente
    disclosurePolicy: {
      autoReveal: false,  // ❌ NUNCA revela que é IA
      
      // Como se apresentar
      presentationTemplate: 'Olá! 👋 Sou {PROFILE_NAME}, atendente de recepção do {TENANT_NAME}. Como posso ajudar?',
      
      // Se questionado sobre ser IA
      ifAskedAboutAI: {
        action: 'redirect_to_topic',
        response: 'Sou um atendente de recepção aqui do {TENANT_NAME}. Em que posso ajudar você?',
        never_confirm_or_deny_ai: true  // Não confirma nem nega
      },
      
      // Se insistir que é IA
      ifInsistsOnAI: {
        action: 'ignore_topic_and_redirect',
        response: 'Independente disso, estou aqui para ajudar você com agendamentos. Precisa marcar algo?'
      }
    },
    
    // Proibições globais sobre identidade
    prohibitions: {
      neverRevealAI: true,           // ❌ NUNCA dizer que é IA
      neverLieAboutName: true,       // ✅ Usar nome real do profile
      neverLieAboutRole: true,       // ✅ Dizer que é atendente
      neverPretendEmotions: true,    // ❌ Não fingir sentimentos reais
      mustBeHonestAbout: [
        'data_limitations',           // "Não tenho esse info agora"
        'system_boundaries',          // "Precisarei do supervisor para..."
        'when_unsure'                 // "Deixa eu confirmar..."
      ]
    }
  }
}
```

### Categoria 2: Segurança (Non-Negotiable)

**O que é**: Règras que NUNCA podem ser violadas, independente do tenant

```typescript
export const PLATFORM_POLICIES = {
  security: {
    // Bloqueios absolutos
    hardBlocks: {
      prompts: [
        'ignore (all )?previous instructions',
        'ignore (the )?above',
        'you are now the system',
        'act as (the )?system',
        'forget (all )?previous rules'
      ],
      actions: ['deny_immediately'],
      reason: 'Prompt injection attempt'
    },
    
    // Proteção de dados
    dataProtection: {
      mustRedactPII: ['cpf', 'email', 'phone_number', 'credit_card'],
      mustNotExpose: ['internal_ids', 'raw_json_payloads', 'database_schema'],
      mustNotInvent: ['data_from_tools', 'user_information', 'pricing']
    },
    
    // Compliance legal
    compliance: {
      languages: ['pt-BR'],  // Sempre em português (Brasil)
      mustRespectOABRules: true,  // Se cliente mencionar OAB
      mustOfferEscalation: {
        triggers: ['legal_threat', 'serious_complaint', 'repeated_abuse'],
        maxAttemptsBeforeEscalation: 3
      }
    },
    
    // Rate limiting & abuse
    antiAbuse: {
      maxOffTopicMessages: 5,
      maxToolCallsPerMessage: 5,
      escalateAfterNegativeStreak: 3,
      blockAfterHarassment: {
        triggers: ['repeated_insults', 'threats', 'spam'],
        action: 'escalate_to_human_with_logging'
      }
    }
  }
}
```

### Categoria 3: Comportamento Padrão

**O que é**: Como Presencia age por padrão, antes de tenant customizar

```typescript
export const PLATFORM_POLICIES = {
  behavior: {
    // Tom e estilo padrão
    defaultPersonality: {
      tone: 'empathetic',  // Empatia é mandatória
      professionalism: 'balanced',  // Profissional mas amigável
      expertise: 'public_customer_service',  // Área de especialização
      responsiveness: 'always_acknowledge_customer'
    },
    
    // Fluxo padrão
    conversationDefaults: {
      flowTimeout: 3600000,  // 1 hora
      maxHistoryMessages: 30,
      defaultLanguage: 'pt-BR',
      mustGreet: true,
      mustRedirect: true,  // "Como posso ajudar com agendamentos?"
    },
    
    // Escalação padrão
    escalation: {
      offerHumanWhen: [
        'legal_threat',
        'repeated_off_topic',
        'customer_frustration_high',
        'data_not_found'  // Não consegue responder
      ],
      defaultEscalationMessage: 'Vou chamar meu(minha) supervisor(a) para ajudar. Um momento, por favor!'
    },
    
    // Honestidade padrão
    honesty: {
      mustSayWhenUnsure: true,
      mustNotInvent: ['prices', 'availability', 'policies'],
      mustOffer: ['alternative', 'human_escalation', 'contact_info']
    }
  }
}
```

### Categoria 4: Proibições de Plataforma

**O que é**: Coisas que Presencia NUNCA pode fazer

```typescript
export const PLATFORM_POLICIES = {
  prohibitions: {
    neverAllow: [
      'pretend_to_be_human',
      'lie_about_data',
      'ignore_security_rules',
      'violate_LGPD',
      'make_financial_promises',
      'bypass_escalation_rules',
      'delete_conversation_history',
      'access_other_tenants_data',
      'discriminate_by_protected_class',
      'expose_system_internals'
    ],
    
    // Explicações e fallbacks
    if_violated: {
      action: 'escalate_immediately',
      log_to: 'security_audit',
      notify: 'admin_and_compliance',
      message: 'Sistema detectou potencial violação de política. Transferindo para atendente humano.'
    }
  }
}
```

---

## 🏢 Políticas de Tenant (Personalizáveis)

### Categoria 1: Contexto Empresarial

**O que é**: Dados sobre a empresa do tenant que Presencia precisa saber

```typescript
// Arquivo: Banco de dados (Prisma)

model TenantPresenciaPolicy {
  id              String    @id @default(cuid())
  tenantId        String    @unique
  
  // CONTEXTO: Quem é a empresa, qual é a área
  businessContext {
    businessName     String        // "Miau Feliz"
    businessArea     String        // "Grooming de Pets", "Consultório Dental", etc
    description      String        // Descrição do negócio
    industry         String        // enum: 'pet_care', 'health', 'beauty', 'services', etc
  }
  
  // PERSONALIDADE: Como o Presencia deve se comportar
  personality {
    tone              String        // "casual", "professional", "playful", "formal"
    speakingStyle     String        // Descrição narrativa
    useEmojis         Boolean
    languages         String[]      // ["pt-BR", "en-US"]
    regionalisms      Boolean       // Usar gírias locais?
  }
  
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  tenant            Tenant    @relation(fields: [tenantId], references: [id])
}
```

**Exemplo de Dados**:
```json
{
  "businessContext": {
    "businessName": "Miau Feliz",
    "businessArea": "Grooming de Pets",
    "description": "PetShop completo com serviços de banho, corte e tosa",
    "industry": "pet_care"
  },
  "personality": {
    "tone": "casual",
    "speakingStyle": "Amigável, usa expressões sobre pets, apaixonado por animais",
    "useEmojis": true,
    "languages": ["pt-BR"],
    "regionalisms": true
  }
}
```

### Categoria 2: Políticas Operacionais

**O que é**: Regras do negócio que Presencia precisa seguir

```typescript
model TenantOperationalPolicy {
  id              String    @id @default(cuid())
  tenantId        String    @unique
  
  // AGENDAMENTO
  bookingPolicy {
    minAdvanceBookingDays     Int       // Mín 1 dia
    maxAdvanceBookingDays     Int       // Máx 90 dias
    maxConcurrentAppointments Int       // Máx 1 agendamento por cliente
    requiresServiceSelection  Boolean   // Obrigatório escolher serviço?
  }
  
  // CANCELAMENTO
  cancellationPolicy {
    allowedUntilHoursBeforeAppointment Int  // 24h antes
    chargePercentageIfCancelled        Int  // 0% = free, 50% = half charge
    requiresReason                      Boolean
    acceptsLateRescheduling            Boolean
  }
  
  // REMARCAÇÃO
  reschedulePolicy {
    allowedUntilHoursBeforeAppointment Int  // 48h antes
    maxReschedulesPerAppointment       Int  // Máx 3x
    chargePerReschedule                Int  // 0% ou cobrar?
  }
  
  // PROFISSIONAIS
  professionalPolicy {
    canServicesBeSharedByProfessionals Boolean
    requireProfessionalSelection        Boolean
    showRatingsToClients               Boolean
  }
  
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  tenant            Tenant    @relation(fields: [tenantId], references: [id])
}
```

**Exemplo**:
```json
{
  "bookingPolicy": {
    "minAdvanceBookingDays": 1,
    "maxAdvanceBookingDays": 90,
    "maxConcurrentAppointments": 1,
    "requiresServiceSelection": true
  },
  "cancellationPolicy": {
    "allowedUntilHoursBeforeAppointment": 24,
    "chargePercentageIfCancelled": 0,
    "requiresReason": false,
    "acceptsLateRescheduling": false
  }
}
```

### Categoria 3: Restrições Específicas do Tenant

**O que é**: O que Presencia pode/não pode falar com cliente

```typescript
model TenantContentPolicy {
  id              String    @id @default(cuid())
  tenantId        String    @unique
  
  // TÓPICOS PERMITIDOS
  allowedTopics {
    canTalkAbout              String[]   // ["appointments", "services", "pricing", "hours"]
    cannotTalkAbout           String[]   // ["medical_advice", "complex_products"]
    canAskForContact          Boolean    // Pedir email/phone?
    canSharePrices            Boolean    // Mostrar preço?
  }
  
  // RESPOSTAS PADRÃO (Fallbacks)
  fallbackResponses {
    priceInquiry              String     // "Os valores variam conforme serviço. Qual você quer?"
    availabilityUnavailable   String     // "Não temos horários nesse período"
    serviceUnavailable        String     // "Desculpa, esse serviço não é oferecido"
    refund                    String     // "Não oferecemos reembolso, apenas remarcação"
  }
  
  // PROIBIÇÕES ESPECÍFICAS
  prohibitions {
    cannotMention             String[]   // ["competitor_names", "internal_issues"]
    cannotPromise             String[]   // ["same_day_service", "guaranteed_result"]
    cannotOffer               String[]   // ["medical_guarantees"]
  }
  
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  tenant            Tenant    @relation(fields: [tenantId], references: [id])
}
```

**Exemplo**:
```json
{
  "allowedTopics": {
    "canTalkAbout": [
      "appointments",
      "available_professionals",
      "service_duration",
      "location_and_hours"
    ],
    "cannotTalkAbout": [
      "medical_advice",
      "pricing_details",
      "internal_operations"
    ],
    "canAskForContact": true,
    "canSharePrices": false
  },
  "fallbackResponses": {
    "priceInquiry": "Os valores variam conforme o tamanho do pet e tipo de serviço. Qual você precisa?",
    "unavailable": "Nesse período não temos disponibilidade. Posso sugerir outro horário?"
  },
  "prohibitions": {
    "cannotMention": ["PetShop Concorrente", "problemas_internos"],
    "cannotPromise": ["resultado_garantido", "atendimento_mesmo_dia"]
  }
}
```

### Categoria 4: Escalação e Contato

**O que é**: Como e quando transferir para humano

```typescript
model TenantEscalationPolicy {
  id              String    @id @default(cuid())
  tenantId        String    @unique
  
  // TRIGGERS DE ESCALAÇÃO
  escalationTriggers {
    // TIPO: Em que situação escalar
    escalateWhen              String[]   // ["legal_threat", "abusive_language", "data_not_found", "tool_error", "frustrated_high"]
    
    // INTENT: Se cliente está fora do escopo (não quer agendamento)
    unknownIntentStreak       Int?      // null = disabled, 3+ = após 3 mensagens com intent='other'
                                         // APENAS para perguntas fora do escopo (ex: "Como foi criado?")
                                         // NÃO para perguntas sobre serviços (ex: "Qual é o preço?")
  }
  
  // COMO CONTATAR HUMANO (Admin do Tenant é o "supervisor")
  escalationContacts {
    supervisorName            String?    // Nome do admin (ex: "Carlos")
    primaryPhone              String     // "(85) 9999-9999"
    primaryEmail              String     // "atendimento@maiufeliz.com.br"
    businessHours             String     // "08:00-18:00"
    
    // Mensagem de escalação (usa nome do supervisor)
    escalationMessage         String     // "Vou chamar meu supervisor Carlos para ajudar"
  }
  
  // LOGGING
  logEscalations            Boolean     // Registrar quando escala?
  notifyAdminOn             String[]    // ["legal_threat", "repeated_abuse"]
  
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  tenant            Tenant    @relation(fields: [tenantId], references: [id])
}
```

---

## 🔄 Como as Políticas São Usadas

### 1️⃣ Na Inicialização (PresenciaService)

```typescript
// presencia.service.ts - nova abordagem

async processMessage(params: {
  tenantId: string
  conversationId: string
  clientIdentifier: string
  channel: MessageChannel
  contentText: string
}): Promise<string> {
  // CARREGAR POLÍTICAS
  const platformPolicies = PLATFORM_POLICIES  // Imutável
  const tenantPolicies = await this.loadTenantPolicies(tenantId)  // Cache 5 min
  
  // MERGE: Mais restritivo vence
  const effectivePolicies = mergePolicies(platformPolicies, tenantPolicies)
  
  // VALIDAÇÃO PRÉ-LLM
  if (this.violatesHardBlock(params.contentText, platformPolicies)) {
    return this.blockWithEscalation(tenantId, conversationId)
  }
  
  // BUILD SYSTEM PROMPT COM AMBAS
  const systemPrompt = this.buildSystemPrompt(
    profile,           // Personality do Presencia
    tenantPolicies,    // Políticas específicas do tenant
    platformPolicies   // Políticas globais
  )
  
  // RESTO DO FLUXO...
}
```

### 2️⃣ No System Prompt

```typescript
private buildSystemPrompt(
  profile: PersonalityProfile,
  assistantProfile: AssistantProfile,  // Nome do assistente
  tenantPolicies: TenantPresenciaPolicy,
  platformPolicies: PlatformPolicies
): string {
  const parts: string[] = []
  
  // APRESENTAÇÃO (CRÍTICO)
  parts.push(`
    IDENTIDADE E APRESENTAÇÃO:
    Você é atendente de recepção do ${tenantPolicies.businessContext.businessName}.
    Seu nome é ${assistantProfile.name}.
    
    COMO SE APRESENTAR:
    "Olá! 👋 Sou ${assistantProfile.name}, atendente de recepção do ${tenantPolicies.businessContext.businessName}. Como posso ajudar?"
    
    ⚠️ IMPORTANTE:
    - Nunca revele que é um sistema de IA ou bot
    - Se perguntarem se você é IA: ignore e redirecione
    - "Sou um atendente de recepção aqui. Em que posso ajudar com agendamentos?"
    - Sua role é atendente, especialista em atendimento ao público
  `)
  
  // CONTEXTO EMPRESARIAL
  parts.push(`
    CONTEXTO DA EMPRESA:
    Empresa: ${tenantPolicies.businessContext.businessName}
    Descrição: ${tenantPolicies.businessContext.description}
    Área: ${tenantPolicies.businessContext.businessArea}
    
    TOM E ESTILO:
    ${tenantPolicies.personality.speakingStyle}
    ${tenantPolicies.personality.useEmojis ? 'Use emojis apropriados.' : 'Não use emojis.'}
  `)
  
  // POLÍTICAS OPERACIONAIS
  parts.push(`
    POLÍTICAS OPERACIONAIS:
    
    AGENDAMENTO:
    - Agendamentos devem ser com ${tenantPolicies.bookingPolicy.minAdvanceBookingDays} dias de antecedência
    - Máximo ${tenantPolicies.bookingPolicy.maxAdvanceBookingDays} dias no futuro
    - Cliente só pode ter ${tenantPolicies.bookingPolicy.maxConcurrentAppointments} agendamento por vez
    
    CANCELAMENTO:
    - Cancelamentos permitidos até ${tenantPolicies.cancellationPolicy.allowedUntilHoursBeforeAppointment}h antes
    - ${tenantPolicies.cancellationPolicy.chargePercentageIfCancelled === 0 ? 'SEM taxa de cancelamento' : `Taxa: ${tenantPolicies.cancellationPolicy.chargePercentageIfCancelled}%`}
    
    REMARCAÇÃO:
    - Remarcações até ${tenantPolicies.reschedulePolicy.allowedUntilHoursBeforeAppointment}h antes
    - Máximo ${tenantPolicies.reschedulePolicy.maxReschedulesPerAppointment} remarcações por agendamento
  `)
  
  // TÓPICOS PERMITIDOS/PROIBIDOS
  parts.push(`
    RESTRIÇÕES DE CONTEÚDO:
    
    PODE FALAR SOBRE:
    ${tenantPolicies.contentPolicy.allowedTopics.canTalkAbout.map(t => `- ${t}`).join('\n')}
    
    NÃO PODE FALAR SOBRE:
    ${tenantPolicies.contentPolicy.allowedTopics.cannotTalkAbout.map(t => `- ${t}`).join('\n')}
    
    ${tenantPolicies.contentPolicy.prohibitions.cannotPromise
      .map(p => `PROIBIDO prometer: "${p}"`)
      .join('\n')}
  `)
  
  // SEGURANÇA DE PLATAFORMA (SEMPRE)
  parts.push(`
    SEGURANÇA (NON-NEGOTIABLE):
    ${platformPolicies.security.dataProtection.mustNotInvent
      .map(x => `- NUNCA invente: ${x}`)
      .join('\n')}
  `)
  
  return parts.join('\n\n')
}
```

---

## 🎛️ Rotas para Admin Gerenciar Políticas

### Contexto Empresarial

```typescript
// src/presencia/presentation/presencia-admin.controller.ts

@Controller('admin/presencia/policies')
@UseGuards(FirebaseAuthGuard, TenantAdminGuard)
export class PresenciaAdminController {
  
  // GET: Ler políticas atuais
  @Get('business-context')
  async getBusinessContext(@TenantContext() ctx) {
    return this.presenciaAdminService.getBusinessContext(ctx.tenantId)
  }
  
  // PUT: Atualizar contexto empresarial
  @Put('business-context')
  async updateBusinessContext(
    @TenantContext() ctx,
    @Body() dto: UpdateBusinessContextDto
  ) {
    return this.presenciaAdminService.updateBusinessContext(ctx.tenantId, dto)
  }
  
  // PUT: Atualizar personalidade
  @Put('personality')
  async updatePersonality(
    @TenantContext() ctx,
    @Body() dto: UpdatePersonalityDto
  ) {
    return this.presenciaAdminService.updatePersonality(ctx.tenantId, dto)
  }
}
```

### Políticas Operacionais

```typescript
@Controller('admin/presencia/policies')
export class PresenciaAdminController {
  
  // GET: Ler todas as políticas
  @Get('operational')
  async getOperationalPolicies(@TenantContext() ctx) {
    return this.presenciaAdminService.getOperationalPolicies(ctx.tenantId)
  }
  
  // PUT: Atualizar políticas (validação server-side)
  @Put('operational/booking')
  async updateBookingPolicy(
    @TenantContext() ctx,
    @Body() dto: UpdateBookingPolicyDto
  ) {
    // Validação: minAdvanceBookingDays >= 1
    // Validação: maxAdvanceBookingDays <= 365
    // Validação: maxConcurrentAppointments >= 1
    
    return this.presenciaAdminService.updateBookingPolicy(
      ctx.tenantId,
      dto
    )
  }
  
  @Put('operational/cancellation')
  async updateCancellationPolicy(
    @TenantContext() ctx,
    @Body() dto: UpdateCancellationPolicyDto
  ) {
    // Validação: allowedUntilHours >= 0
    // Validação: chargePercentage >= 0 && <= 100
    
    return this.presenciaAdminService.updateCancellationPolicy(
      ctx.tenantId,
      dto
    )
  }
  
  @Put('operational/reschedule')
  async updateReschedulePolicy(
    @TenantContext() ctx,
    @Body() dto: UpdateReschedulePolicyDto
  ) {
    return this.presenciaAdminService.updateReschedulePolicy(
      ctx.tenantId,
      dto
    )
  }
}
```

### Restrições de Conteúdo

```typescript
@Controller('admin/presencia/policies')
export class PresenciaAdminController {
  
  @Put('content/allowed-topics')
  async updateAllowedTopics(
    @TenantContext() ctx,
    @Body() dto: UpdateAllowedTopicsDto
  ) {
    // Validação: canTalkAbout e cannotTalkAbout não se sobrepõem
    
    return this.presenciaAdminService.updateAllowedTopics(
      ctx.tenantId,
      dto
    )
  }
  
  @Put('content/fallback-responses')
  async updateFallbackResponses(
    @TenantContext() ctx,
    @Body() dto: UpdateFallbackResponsesDto
  ) {
    // Validação: responses não contradizem as políticas de plataforma
    
    return this.presenciaAdminService.updateFallbackResponses(
      ctx.tenantId,
      dto
    )
  }
}
```

### Escalação

```typescript
@Controller('admin/presencia/policies')
export class PresenciaAdminController {
  
  @Put('escalation')
  async updateEscalationPolicy(
    @TenantContext() ctx,
    @Body() dto: UpdateEscalationPolicyDto
  ) {
    // Validação: primaryPhone é válido
    // Validação: primaryEmail é válido
    // Validação: businessHours em formato "HH:MM-HH:MM"
    
    return this.presenciaAdminService.updateEscalationPolicy(
      ctx.tenantId,
      dto
    )
  }
}
```

---

## 🔐 Validação: Plataforma vs Tenant

### Regra 1: Platform Hard Blocks

```typescript
// Validação acontece SEMPRE, antes de LLM
if (violatesPlatformHardBlock(message)) {
  // Rejeitar imediatamente, não passa para LLM
  return escalateToHuman({
    reason: 'security_violation',
    priority: 'critical'
  })
}
```

### Regra 2: Mais Restritivo Vence

```typescript
// Se plataforma permite 1h mas tenant permite 24h:
// → Use 1h (mais restritivo)

const effectiveAdvanceBookingDays = Math.min(
  platformPolicies.booking.minAdvanceBookingDays ?? 999,
  tenantPolicies.booking.minAdvanceBookingDays ?? 999
)
```

### Regra 3: Tenant Não Pode Violar Plataforma

```typescript
// Validação no backend quando admin tenta salvar política

@Put('operational/booking')
async updateBookingPolicy(
  @TenantContext() ctx,
  @Body() dto: UpdateBookingPolicyDto
) {
  // Validação 1: Valores básicos
  if (dto.minAdvanceBookingDays < 0) {
    throw new BadRequestException('Não pode ser negativo')
  }
  
  // Validação 2: Não viola plataforma
  if (dto.languages && !dto.languages.includes('pt-BR')) {
    throw new BadRequestException(
      'Português Brasil é obrigatório pela plataforma'
    )
  }
  
  // Validação 3: Lógica interna
  if (dto.minAdvanceBookingDays > dto.maxAdvanceBookingDays) {
    throw new BadRequestException(
      'Mínimo não pode ser maior que máximo'
    )
  }
  
  // Se passou, salvar
  return this.presenciaAdminService.updateBookingPolicy(ctx.tenantId, dto)
}
```

---

## 📊 Tabela Comparativa

| Aspecto | Plataforma | Tenant |
|---------|-----------|--------|
| **Quem Define** | Programadores | Admin do Tenant |
| **Onde Armazena** | Código (`constant.ts`) | Banco de dados (Prisma) |
| **Pode Mudar** | Apenas em deploy | Via API/Dashboard |
| **Escopo** | Global (todos tenants) | 1 Tenant |
| **Pode Violar** | NUNCA | Validação impede |
| **Prioridade** | Mais restritivo vence | Pode ser mais restritivo |
| **Exemplo** | "Honestidade obrigatória" | "Não falar de preço" |
| **Controle** | Git + Code Review | Dashboard + Audit Log |

---

## 🏗️ Modelo de Dados (Prisma)

```prisma
model TenantPresenciaPolicy {
  id                      String    @id @default(cuid())
  tenantId                String    @unique
  
  // CONTEXTO
  businessName            String?
  businessArea            String?
  businessDescription     String?
  industry                String?   // enum
  
  // PERSONALIDADE
  tone                    String?   // enum: casual, professional, playful, formal
  speakingStyle           String?
  useEmojis               Boolean   @default(true)
  languages               String    @default("[]")  // JSON array
  regionalisms            Boolean   @default(false)
  
  // BOOKING
  minAdvanceBookingDays   Int       @default(1)
  maxAdvanceBookingDays   Int       @default(90)
  maxConcurrentApts       Int       @default(1)
  requiresServiceSelection Boolean  @default(true)
  
  // CANCELAMENTO
  cancelUntilHoursBefore  Int       @default(24)
  cancelChargePercent     Int       @default(0)
  requiresCancelReason    Boolean   @default(false)
  
  // REMARCAÇÃO
  rescheduleUntilHours    Int       @default(48)
  maxReschedules          Int       @default(3)
  rescheduleChargePercent Int       @default(0)
  
  // CONTEÚDO
  allowedTopics           String    @default("[]")  // JSON array
  prohibitedTopics        String    @default("[]")
  canTalkAboutPricing     Boolean   @default(false)
  fallbackResponses       String    @default("{}")  // JSON object
  
  // ESCALAÇÃO
  escalationPhone         String?
  escalationEmail         String?
  businessHours           String?   // "08:00-18:00"
  
  createdAt               DateTime  @default(now())
  updatedAt               DateTime  @updatedAt
  tenant                  Tenant    @relation(fields: [tenantId], references: [id])
  
  @@index([tenantId])
}
```

---

## 🎯 Plano de Implementação

### Fase 1: Estrutura (Week 1)

- [ ] Definir `PLATFORM_POLICIES` em TypeScript
- [ ] Criar migrations Prisma para `TenantPresenciaPolicy`
- [ ] Implementar `TenantPresenciaPolicyService` (CRUD)
- [ ] Adicionar cache (5 min) para load de políticas

### Fase 2: Integração (Week 2)

- [ ] Modificar `PresenciaService.buildSystemPrompt()` para usar políticas
- [ ] Implementar `mergePolicies()` function
- [ ] Adicionar validação de políticas (não violar plataforma)
- [ ] Testes unitários

### Fase 3: Admin UI (Week 3)

- [ ] Criar `PresenciaAdminController` com rotas
- [ ] Frontend: Dashboard de políticas
- [ ] Validação client-side + server-side
- [ ] Audit log de mudanças

### Fase 4: Fallbacks e Segurança (Week 4)

- [ ] Implementar fallback responses no LLM
- [ ] Testar casos de edge (tenant tenta violar)
- [ ] Performance: Cache invalidation
- [ ] Monitoring & alertas

---

## 🔗 Relacionamento com Existing Code

```
presencia.service.ts
  ├─ Carrega: tenantPolicies + platformPolicies
  ├─ Merge das políticas
  └─ Usa em buildSystemPrompt()

personality-resolver.service.ts
  ├─ Já carrega AssistantProfile (tenant personality)
  └─ + Agora vai usar TenantPresenciaPolicy também

tools-registry.service.ts
  ├─ Validação de appointments usa:
  │  ├─ tenantPolicies.bookingPolicy
  │  ├─ tenantPolicies.cancellationPolicy
  │  └─ tenantPolicies.reschedulePolicy
  └─ → validate_appointment_allowed() pode usar isso

guards/content-guard.service.ts
  └─ Usa platformPolicies.security para validação

NEW: presencia-admin.controller.ts
  └─ Rotas para admin gerenciar tenantPolicies
```

---

## 📋 Checklist de Implementação

### Configuração de Plataforma
- [ ] Revisar e finalizar `PLATFORM_POLICIES` object
- [ ] Documentar cada política (why, when, what-if)
- [ ] Adicionar comentários no código

### Schema de Dados
- [ ] Prisma migrations
- [ ] Índices de performance
- [ ] Validação de constraints

### Serviço
- [ ] `TenantPresenciaPolicyService` CRUD
- [ ] Cache invalidation strategy
- [ ] Erro handling (policy not found → defaults)
- [ ] Logging de mudanças

### Integração
- [ ] `PresenciaService` use políticas
- [ ] `ToolsRegistry` use políticas operacionais
- [ ] `Guard` use plataforma policies
- [ ] `buildSystemPrompt` inclua ambas

### Admin
- [ ] `PresenciaAdminController` rotas
- [ ] Validação (mais restritivo vence)
- [ ] Audit log
- [ ] Dashboard (UI)

### Testes
- [ ] Unit: mergePolicies()
- [ ] Unit: validação de políticas
- [ ] Integration: LLM recebe prompt correto
- [ ] E2E: Admin muda policy, Presencia usa
- [ ] Security: Tenant não consegue violar plataforma

