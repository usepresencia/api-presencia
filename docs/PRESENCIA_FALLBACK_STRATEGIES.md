# Estratégias de Fallback: Presencia é Secretária Inteligente

## 🎯 Princípio

Presencia não escala por problemas que consegue resolver sozinha.

```
Problema → Tenta resolver automaticamente
        ├─ Se consegue → ✅ Resolvido
        └─ Se não consegue → Escala para supervisor
```

---

## 📋 Estratégias de Fallback por Cenário

### 1. ❌ Horário Ocupado (Time Slot Conflict)

**Situação**:
```
Cliente: "Quero agendar para quinta 15h"
Presencia: create_appointment(quinta, 15h) → ERRO: Time slot conflict
```

**Estratégia de Fallback**:
```typescript
async bookAppointment(params) {
  try {
    return await toolsRegistry.execute('create_appointment', {
      dateTime: "quinta 15h",
      ...
    })
  } catch (error) {
    if (error.code === 'TIME_SLOT_CONFLICT') {
      // ✅ PRESENCIA TRATA AUTOMATICAMENTE
      
      // 1. Busca alternativas
      const alternatives = await toolsRegistry.execute(
        'get_available_slots',
        { date: 'quinta' }
      )
      // Retorna: [14h, 16h, 17h]
      
      // 2. Oferece ao cliente
      return {
        status: 'offer_alternatives',
        message: `Desculpa! Esse horário foi ocupado agora.
                  Mas achei outras opções:
                  - 14h
                  - 16h  
                  - 17h
                  
                  Qual você prefere?`,
        alternatives: alternatives
      }
      
      // 3. Cliente escolhe → Tenta criar novamente
      // Se escolhe 16h:
      //   → create_appointment(quinta, 16h)
      //   → Se sucesso: ✅ Pronto!
      //   → Se falha novamente: Tenta próxima alternativa
      
      // 4. Se esgotou alternativas:
      //   → Aí sim, ESCALA para supervisor
    } else if (error.code === 'DATABASE_TIMEOUT') {
      // ❌ ERRO TÉCNICO: Usa retry logic
      return await executeToolWithRetry('create_appointment', ...)
    } else {
      // ❌ ERRO DESCONHECIDO: Escala
      throw error
    }
  }
}
```

**Resultado**:
```
✅ Cliente não precisa ser escalado
✅ Presencia resolveu automaticamente
✅ Cliente marcou um dos horários alternativos
```

---

### 2. ❌ Serviço Não Disponível para Esse Profissional

**Situação**:
```
Cliente: "Quero corte de cabelo com João"
João: Só faz tosa, não corte
Presencia: validate_service_for_professional(joão, corte) → ERRO
```

**Estratégia de Fallback**:
```typescript
async suggestAlternativeProfessional(serviceId, preferredProfessional) {
  // ❌ Profissional preferido não oferece esse serviço
  
  // ✅ Busca outros que oferecem
  const alternatives = await toolsRegistry.execute(
    'list_available_professionals',
    { serviceId: 'corte_cabelo' }
  )
  // Retorna: [Marina, Carlos, Ana]
  
  // ✅ Oferece alternativa
  return {
    status: 'professional_not_available',
    message: `Infelizmente João não faz corte de cabelo, 
             só tosa. Mas temos outros profissionais:
             - Marina (especialista em cortes)
             - Carlos
             - Ana
             
             Qual você prefere?`,
    alternatives: alternatives
  }
}
```

**Resultado**:
```
✅ Presencia ofereceu alternativa
✅ Cliente não foi escalado
✅ Negócio não foi perdido
```

---

### 3. ❌ Data Fora da Política (Muito Antecedência)

**Situação**:
```
Cliente: "Quero marcar para 6 meses"
Policy: maxAdvanceBookingDays = 90
Presencia: validate_appointment_allowed(...) → ERRO: "Muito antecipado"
```

**Estratégia de Fallback**:
```typescript
async suggestEarliestAvailableDate(requestedDate, tenantPolicy) {
  if (isTooFarInFuture(requestedDate, tenantPolicy)) {
    // ✅ Oferece próxima data permitida
    const earliestAllowed = addDays(today, tenantPolicy.maxAdvanceBookingDays)
    
    return {
      status: 'date_out_of_policy',
      message: `Só agendamos até ${earliestAllowed.toLocaleDateString()}.
               Posso agendar para essa data? Ou você prefere outro dia?`,
      maxAdvanceDate: earliestAllowed
    }
  }
}
```

**Resultado**:
```
✅ Presencia explicou a limitação
✅ Ofereceu alternativa imediata
✅ Cliente consegue agendar
```

---

### 4. ❌ Informação Não Encontrada (Mas Tem Alternativa)

**Situação**:
```
Cliente: "Quanto custa banho?"
Presencia: contentPolicy.canTalkAboutPricing = false
           (Tenant não quer revelar preço via chat)
```

**Estratégia de Fallback**:
```typescript
async handlePricingQuestion() {
  const policy = await getPolicy(tenantId)
  
  if (!policy.contentPolicy.canTalkAboutPricing) {
    // ✅ Oferece alternativa (não escala)
    
    return {
      message: `Os valores variam bastante conforme 
               o tamanho do seu pet!
               
               Posso fazer uma estimativa se você 
               me disser o tamanho. Qual é?`,
      // Se cliente disser "poodle pequeno":
      // → Presencia usa get_service_details()
      // → Retorna preço real
      // → Cliente informado sem escalar
    }
  }
}
```

**Resultado**:
```
✅ Presencia deu resposta útil
✅ Manteve foco na conversa
✅ Não escalou por pergunta comum
```

---

### 5. ❌ Validação de Agendamento Falhou (Múltiplas Razões)

**Situação**:
```
Cliente: "Quero remarcar meu agendamento"
Presencia: check_reschedule_allowed(apt_id, nova_data) → ERRO

Possíveis erros:
- Passou do deadline de remarcação (24h antes)
- Já remarcou 3x (limite atingido)
- Nova data está em conflito
```

**Estratégia de Fallback (por tipo de erro)**:

#### 5a. Passou do Deadline
```typescript
if (error.code === 'DEADLINE_PASSED') {
  // ✅ Oferece cancelamento + novo agendamento
  
  return {
    message: `Desculpa, passou do prazo de remarcação (24h antes).
             Mas posso:
             1. Cancelar esse agendamento
             2. Marcar um novo
             
             Quer fazer isso?`,
    options: ['cancelar_e_remarcar', 'manter']
  }
}
```

#### 5b. Atingiu Limite de Remarcações
```typescript
if (error.code === 'MAX_RESCHEDULES_REACHED') {
  // ✅ Explica e oferece alternativa
  
  return {
    message: `Você já remarcou esse agendamento 3x.
             Pra evitar problemas, precisamos confirmar
             esse horário agora.
             
             Quer confirmar ou cancelar?`,
    options: ['confirmar', 'cancelar']
  }
}
```

#### 5c. Nova Data em Conflito
```typescript
if (error.code === 'TIME_SLOT_CONFLICT') {
  // ✅ Busca alternativas (mesmo de create_appointment)
  
  const alternatives = await getAvailableSlots(
    professionalId,
    requestedDate
  )
  
  return {
    message: `Esse horário está ocupado. 
             Outras opções no mesmo dia:
             - 14h
             - 16h
             
             Qual você quer?`,
    alternatives: alternatives
  }
}
```

---

## 🎯 Matriz de Decisão: Resolver vs Escalar

| Erro | Presencia Consegue Resolver? | Estratégia |
|------|------------------------------|-----------|
| Time slot conflict | ✅ SIM | Busca alternativas com get_available_slots() |
| Service não disponível | ✅ SIM | Lista outros profissionais |
| Data muito no futuro | ✅ SIM | Oferece data máxima permitida |
| Preço (pode falar) | ✅ SIM | Retorna get_service_details() |
| Preço (não pode falar) | ✅ SIM | Oferece estimativa após perguntar tamanho |
| Passou deadline remarcação | ✅ SIM | Oferece cancelar + remarcar novo |
| Limite remarcações atingido | ✅ SIM | Oferece confirmar ou cancelar |
| Database timeout | ⚠️ RETRY | Tenta 4x com exponential backoff |
| Unknown/Unexpected error | ❌ NÃO | ESCALA para supervisor |
| Pergunta fora do escopo | ❌ NÃO | ESCALA para supervisor |
| Legal threat | ❌ NÃO | ESCALA IMEDIATO |
| Abuso/xingamentos (3x) | ❌ NÃO | ESCALA |

---

## 💡 Exemplo Completo: Conversação Inteligente

```
Cliente: "Olá, quero agendar um banho para quinta de tarde"
Presencia: "Oi! Qual raça é seu pet?"

Cliente: "Poodle médio, 15h"
Presencia: [Tenta create_appointment(quinta, 15h)]
           → Erro: "Time slot conflict"
           
           [NÃO ESCALA! Busca alternativas]
           [get_available_slots(quinta) → [14h, 16h, 17h]]

           "Desculpa! Esse horário foi ocupado agora.
           Mas achei outras opções:
           - 14h (uma hora antes)
           - 16h (uma hora depois)
           - 17h
           
           Qual você prefere?"

Cliente: "16h tá bom"
Presencia: [Tenta create_appointment(quinta, 16h)]
           → ✅ Sucesso!
           
           "Perfeito! Seu agendamento:
           📅 Quinta de tarde às 16h
           🐕 Banho - Poodle médio
           👤 Marina será sua atendente
           
           Você recebe confirmação no WhatsApp!
           Faltam dúvidas?"

Cliente: "Quanto custa?"
Presencia: [Consulta contentPolicy.canTalkAboutPricing]
           → False (tenant não quer revelar)
           
           [NÃO ESCALA! Oferece estimativa]
           [get_service_details(banho) → retorna preço]
           
           "Banho em poodle médio fica em torno de R$ 80.
           Você pode confirmar direto com Marina 
           quando chegar!
           
           Alguma coisa mais?"

Cliente: "Nada, até quinta!"
Presencia: ✅ CONVERSAÇÃO COMPLETA SEM ESCALAR
```

---

## ✅ Checklist de Fallbacks a Implementar

- [ ] Time slot conflict → buscar alternativas
- [ ] Service unavailable para profissional → listar outros
- [ ] Data muito no futuro → oferecer máximo permitido
- [ ] Data muito próxima → informar limite
- [ ] Preço (política permite) → retornar dados reais
- [ ] Preço (política não permite) → oferecer estimativa contextual
- [ ] Passou deadline remarcação → oferecer cancelar + novo
- [ ] Limite remarcações → informar e oferecer opções
- [ ] Nova data em conflito → buscar alternativas
- [ ] Profissional indisponível naquela data → buscar outras datas
- [ ] Database error → retry logic
- [ ] Pergunta fora do escopo → reconhecer + redirecionar
- [ ] Legal threat → escalar imediato
- [ ] Abuso/xingamento → contador + escalar após 3x

---

## 🎯 Resumo

**Presencia não é um bot reativo que apenas responde.**

**Presencia é uma secretária proativa que:**
- Resolve problemas sozinha quando consegue
- Oferece alternativas automaticamente
- Só escala quando realmente precisa
- Mantém cliente satisfeito sem humano intervir

Isso reduz carga no supervisor e melhora experiência do cliente.

