# Phone Number Normalization Strategy

## Problema

Frontend e backend tratam números de telefone brasileiros de forma inconsistente:

```
Backend recebe:  +554588383189  (sem 9)
Backend armazena: +554588383189 (sem 9)
Frontend busca:  +5545988383189 (com 9)
Resultado: Conversas diferentes para o mesmo cliente ❌
```

WhatsApp trata ambos os formatos como o **mesmo número**, mas nossos sistemas criavam registros separados.

## Solução

### Padrão Adotado: E.164 COM 9

Para números brasileiros móvel (11 dígitos):
```
Entrada: +554588383189         → Saída: +5545988383189
Entrada: +5545988383189        → Saída: +5545988383189
Entrada: 5545988383189         → Saída: +5545988383189
Entrada: (45) 98838-3189       → Saída: +5545988383189
```

**Regra:** Para números com 11+ dígitos (móvel), garantir que tenha o 9 na 3ª posição (após país+DDD).

### Padrão para Fixo

Números fixos (10 dígitos) seguem E.164 simples:
```
Entrada: +5545 3838-3189       → Saída: +554538383189
Entrada: 554538383189          → Saída: +554538383189
```

## Implementação

### Backend

#### 1. Função de Normalização
**Arquivo:** `src/shared/utils/phone-normalizer.util.ts`

```typescript
import { normalizePhoneNumber, arePhoneNumbersEqual } from '@/shared/utils/phone-normalizer.util';

// Normalizar
const normalized = normalizePhoneNumber('+554588383189');
// Result: "+5545988383189"

// Comparar
const equal = arePhoneNumbersEqual('+554588383189', '+5545988383189');
// Result: true
```

#### 2. Pontos de Aplicação

| Componente | Local | O que normaliza |
|-----------|-------|-----------------|
| **Webhook WhatsApp** | `whatsapp-webhook.controller.ts:61` | `clientIdentifier` ao receber |
| **Contact Repository** | `whatsapp-webhook.controller.ts:66-82` | Busca e atualiza contatos |
| **Conversation Repository** | `conversation.prisma.repository.ts:32` | Busca/cria conversas |
| **Webhook (fallback)** | `whatsapp-webhook.controller.ts:135-162` | Busca conversas antigas |

#### 3. Compatibilidade com Dados Antigos

O código implementa busca inteligente:

```typescript
// Primeira tentativa: buscar pelo número normalizado
const conversation = findUnique({...phoneE164});

// Fallback: buscar pelo número SEM 9 (dados antigos)
if (!conversation) {
    const phoneWithoutNine = phoneE164.replace(/(\+55\d{2})9(\d{8})$/, '$1$2');
    const legacy = findUnique({...phoneWithoutNine});
    
    // Quando encontra, atualiza para formato normalizado
    if (legacy) {
        update({...phoneE164});
    }
}
```

Isso significa:
- ✅ Conversas antigas com `+554588383189` serão encontradas e migradas para `+5545988383189`
- ✅ Não há perda de dados
- ✅ Transição transparente

### Frontend

#### 1. Função de Normalização (Next.js/React)
**Arquivo:** `src/lib/phone/normalize.ts`

```typescript
import { normalizePhoneNumber } from '@/lib/phone/normalize';

// Ao exibir número
const displayPhone = normalizePhoneNumber(conversation.clientIdentifier);

// Ao comparar
const isSameClient = arePhoneNumbersEqual(phone1, phone2);
```

#### 2. Pontos de Aplicação

- Hook `usePresenciaConversations`: normalizar ao retornar
- Component `ChatWindow`: usar normalizado ao exibir contato
- Component `PresenciaSidebar`: normalizar na lista

#### 3. WebSocket

Não requer alteração - backend enviará número normalizado.

## Fluxo Completo

```
┌─────────────────────────────────────────────────────────────┐
│ Mensagem chega no webhook                                    │
│ clientIdentifier: "+554588383189"                            │
└────────────────┬────────────────────────────────────────────┘
                 ↓
┌─────────────────────────────────────────────────────────────┐
│ whatsapp-webhook.controller.ts:61                            │
│ normalizePhoneNumber("+554588383189")                        │
│ → "+5545988383189"                                          │
└────────────────┬────────────────────────────────────────────┘
                 ↓
┌─────────────────────────────────────────────────────────────┐
│ Busca Contact (compatível com dados antigos)                │
│ 1. Buscar por +5545988383189                                │
│ 2. Se não encontrar, buscar por +554588383189              │
│ 3. Se encontrar, atualizar para +5545988383189             │
└────────────────┬────────────────────────────────────────────┘
                 ↓
┌─────────────────────────────────────────────────────────────┐
│ Busca/Cria Conversation (repository normaliza)              │
│ conversation.findOrCreateByChannel(                         │
│   tenantId, "+5545988383189", "whatsapp"                   │
│ )                                                            │
│ → Sempre armazena normalizado                               │
└────────────────┬────────────────────────────────────────────┘
                 ↓
┌─────────────────────────────────────────────────────────────┐
│ Retorna para Frontend via WebSocket                         │
│ {                                                            │
│   event: 'new_message',                                     │
│   data: {                                                   │
│     clientIdentifier: "+5545988383189" ✅                  │
│   }                                                          │
│ }                                                            │
└─────────────────────────────────────────────────────────────┘
                 ↓
┌─────────────────────────────────────────────────────────────┐
│ Frontend normaliza e exibe                                  │
│ normalizePhoneNumber("+5545988383189")                      │
│ → Mesma conversa ✅                                         │
└─────────────────────────────────────────────────────────────┘
```

## Testes

### Backend

```bash
# Teste unitário para normalização
npm test -- phone-normalizer.util.spec.ts

# Casos de teste cobertos:
✓ +554588383189 → +5545988383189
✓ +5545988383189 → +5545988383189
✓ 5545988383189 → +5545988383189
✓ (45) 98838-3189 → +5545988383189
✓ Números fixos mantêm padrão
✓ arePhoneNumbersEqual funcionando
```

### Integração

```bash
# 1. Enviar webhook com +554588383189
POST /webhook/whatsapp

# 2. Verificar se foi normalizado no banco
SELECT clientIdentifier FROM Conversation
# Esperado: +5545988383189

# 3. Verificar se contato antigo foi atualizado
SELECT phoneE164 FROM Contact WHERE id = '...'
# Esperado: +5545988383189
```

## Monitoramento

### Queries para verificar status de migração

```sql
-- Contatos ainda com número antigo (sem 9)
SELECT COUNT(*) FROM Contact 
WHERE tenantId = '...' 
AND phoneE164 LIKE '+55%8______' 
AND channel = 'whatsapp';

-- Conversas ainda com número antigo
SELECT COUNT(*) FROM Conversation
WHERE tenantId = '...'
AND clientIdentifier LIKE '+55%8______'
AND channel = 'whatsapp';
```

## FAQ

### P: E se o usuário tiver ambos os números (com e sem 9) cadastrados?
**R:** Improvável no WhatsApp (ele trata como mesmo número), mas se acontecer:
1. A busca intelligent encontrará o mais recente
2. Na próxima mensagem, atualizará para normalizado
3. Dados duplicados podem ser consolidados em migration

### P: Números internacionais funcionam?
**R:** Sim! A função detecta padrão brasileiro e ignora outros. Exemplo:
- `+1-555-123-4567` → `+15551234567` (sem alteração, não é Brasil)

### P: Preciso rodar migration?
**R:** Opcional. O código implementa busca inteligente, então funciona sem migration. Porém, recomenda-se migration para:
- Performance: evitar fallback de busca
- Limpeza: consolidar dados duplicados

### P: Outras channels precisam de normalização?
**R:** Atualmente apenas WhatsApp. Outras channels usam userId, não telefone.
