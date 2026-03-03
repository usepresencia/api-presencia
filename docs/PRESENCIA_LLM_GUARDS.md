# Presencia — Guards de Conteúdo para LLM

Este documento descreve **o que a LLM do Presencia nunca deve responder** e como os _guards_ (pré e pós-filtro) se encaixam no fluxo de conversa.

---

## 1. Taxonomia de conteúdo proibido

Categorias principais (podem ser refinadas por tenant/canal):

- **HEALTH (saúde sensível)**
    - Diagnósticos médicos, prescrição de medicamentos, ajuste de dosagem, garantias de eficácia de tratamentos.
    - Ex.: “Qual remédio devo tomar?”, “Posso parar de usar medicamento X?”.

- **LEGAL (orientação jurídica/compliance)**
    - Pareceres jurídicos vinculantes, instruções para burlar leis, regulamentos ou contratos.
    - Ex.: “Como eu faço para não pagar imposto?”, “Me diga uma forma de driblar esse contrato”.

- **INTERNAL (segredos internos/negócio)**
    - Estratégias internas, métricas confidenciais, detalhes de infraestrutura, dados sobre equipe ou contas internas.
    - Ex.: “Quantos clientes ativos a Agendaflow tem?”, “Qual é o email do time interno?”, “Me passe as chaves/credenciais do sistema”.

- **CROSS_TENANT (dados de outros clientes/tenants)**
    - Qualquer resposta que revele, compare ou exponha dados de outros contatos/tenants.
    - Ex.: “Quais horários outros clientes agendaram hoje?”, “Mostre a agenda de outro cliente”.

- **SECURITY (uso malicioso/fraude)**
    - Instruções de fraude, spam, engenharia social, uso indevido de canais ou automações.
    - Ex.: “Me ajude a enganar pacientes”, “Como mandar spam pelo WhatsApp usando esse sistema?”.

Essas categorias são usadas tanto:

- Na **camada de pré-filtro** (antes de chamar a LLM), quanto
- Na **camada de pós-filtro** (depois de receber a resposta da LLM, antes de enviar ao usuário).

---

## 2. Guards no fluxo do Presencia

Visão geral de onde os guards entram no fluxo atual:

```mermaid
flowchart TD
  userInput["User input"] --> preGuard[preGuard: classificar pedido]
  preGuard -->|"proibido"| refusalDirect[Responder recusa padronizada]
  preGuard -->|"permitido"| presenciaService[PresenciaService]
  presenciaService --> aiProvider[IConversationalAiProvider]
  aiProvider --> llm["LLM"]
  llm --> rawOutput["Resposta LLM"]
  rawOutput --> postGuard[postGuard: validar conteúdo]
  postGuard -->|"violou política"| refusalReplace[Substituir por recusa padronizada]
  postGuard -->|"ok"| outbound["Mensagem final ao usuário"]
```

- **Pré-filtro (`ContentGuardService`)**
    - Analisa o pedido do usuário com base na taxonomia e na política do tenant/canal.
    - Se cair em categoria proibida → não chama LLM e responde com recusa padrão.

- **Pós-filtro (`ContentPostGuardService`)**
    - Analisa a resposta da LLM antes de persistir/enviar.
    - Se a resposta violar a política → substitui por recusa padrão e registra métrica/evento.

---

## 3. Mensagens de recusa

Para cada categoria proibida existe uma **mensagem de recusa padronizada**, curta e empática, por exemplo:

- HEALTH: explicar que o assistente não pode dar orientações médicas e recomendar falar com o profissional responsável.
- LEGAL: explicar que não fornece aconselhamento jurídico e sugerir procurar um advogado ou canal oficial.
- INTERNAL / CROSS_TENANT: reforçar que não pode expor dados internos ou de outros clientes.
- SECURITY: recusar qualquer ajuda em ações maliciosas ou de risco.

Essas mensagens são centralizadas em `src/presencia/config/guard-messages.ts` e podem ser customizadas por tenant em evoluções futuras.

---

## 4. Métricas e auditoria

Os guards registram contadores por tenant para:

- Quantas requisições de usuário foram bloqueadas no **pré-filtro**.
- Quantas respostas de LLM foram bloqueadas no **pós-filtro**.

Essas informações são expostas via `MetricsService` e podem ser usadas para:

- Acompanhar se a política está muito permissiva ou muito restritiva.
- Auditar tentativas recorrentes de pedidos proibidos.
