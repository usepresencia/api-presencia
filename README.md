# Agendaflow API

API backend do **Agendaflow**, plataforma de agendamento e relacionamento focada em negócios de serviços (clínicas, estúdios, profissionais liberais etc.).  
Este é um projeto interno da empresa e atua como backend central para agendamento, CRM leve, Presencia (assistente/automação de comunicação) e integrações externas.

## Visão geral do produto

O **Agendaflow** combina:

- **Gestão de agenda e catálogo de serviços** (profissionais, horários, endereços, serviços, disponibilidade).
- **CRM leve de contatos** (clientes, histórico de visitas, comportamento, estágios de relacionamento).
- **Comunicação inteligente com clientes**, incluindo o módulo **Presencia**, que orquestra conversas, lembretes e campanhas principalmente via WhatsApp.
- **Integrações com calendários e canais externos**, como **Google Calendar** e **WhatsApp Business**, para evitar conflitos de agenda e garantir presença.
- **Camada de billing e entitlement**, para planos, assinaturas e controle de recursos disponíveis por tenant.

Esta API é o backend central que oferece recursos de identidade, multi-tenant, agendamentos, notificações, Presencia e integrações, sendo consumida pelos produtos e interfaces da empresa (aplicações cliente, painéis internos, etc.).

## Escopo deste repositório (`api-agendaflow`)

O repositório `api-agendaflow` concentra a **API backend** do Agendaflow, construída em **NestJS** com **Prisma** sobre banco relacional (PostgreSQL). Em alto nível, este serviço é responsável por:

- **Identidade e multi-tenant** (usuários, tenants, memberships, permissões de plataforma).
- **Catálogo e agenda** (profissionais, endereços, serviços, horários, agendamentos, avaliações, favoritos, notificações internas).
- **CRM de contatos** (contatos, estágios, comportamento agregado).
- **Presencia** (conversas, mensagens, estado de conversa, eventos de domínio, triggers de automação, perfis de assistente).
- **Integrações externas** (Google Calendar, WhatsApp Business, outros canais).
- **Billing e entitlement** (planos, assinaturas, pagamentos, recursos habilitados por tenant).

A API é exposta sob o prefixo `api/v1` e provê tanto endpoints REST quanto canais de WebSocket para funcionalidades em tempo real (por exemplo, atualizações de conversas Presencia).

## Arquitetura em alto nível

O serviço segue uma arquitetura modular em NestJS, organizada por domínios e contextos (por exemplo `shared`, `professional`, `client`, `presencia`, `integrations`, `platform`, etc.), com uma camada de persistência compartilhada baseada em **Prisma**.

Em termos de dados, o diagrama `[diagrams/agendaflow.puml](diagrams/agendaflow.puml)` documenta o **schema completo** (identidade, tenants, contatos, profissionais, serviços, agendamentos, reviews, favoritos, notificações, billing, Presencia, integrações, etc.), servindo como referência de domínio.

### Principais domínios e módulos

- **Identidade, tenants e acesso à plataforma**
    - `User`, `Tenant`, `Membership`, `PlatformAccess`.
    - Gestão de usuários autenticados (via Firebase), contas de negócio (tenants), vínculos e papéis (`CLIENT`, `PROFESSIONAL`, `RECEPTION`, `ADMIN`) e acessos especiais de plataforma (`SUPPORT`, `ADMIN`).

- **CRM de contatos**
    - `Contact`, `ContactLink`, `ContactBehaviorSnapshot`.
    - Base de contatos por tenant, com estágios de relacionamento, tags e métricas agregadas (taxas de presença, no-show, recência, recorrência, etc.), alimentando decisões de comunicação e Presencia.

- **Catálogo, agenda e experiência do profissional**
    - `ProfessionalProfile`, `Address`, `Service`, `ProfessionalAvailability`, `Appointment`.
    - Núcleo de agendamento: perfis de profissionais, locais de atendimento, serviços, disponibilidade e agendamentos com snapshots de serviço/profissional, forma de pagamento e recorrência.
    - `Review`, `Favorite`, `Notification`, `UserNotificationPreferences`.
    - Experiência do cliente (avaliações, favoritos, notificações internas e preferências).
    - Persistência destes componentes organizada via `AgendaPersistenceModule` (`src/shared/infrastructure/persistence/agenda-persistence.module.ts`).

- **Billing e entitlement**
    - `Subscription`, `Entitlement`, `Payment`.
    - Assinaturas por tenant com planos (`essential`, `pro`, `studio`), status de ciclo de vida e registros de pagamento, além de entitlements que controlam quais features cada tenant pode usar.

- **Presencia: conversas, automações e assistente**
    - `Conversation`, `Message`, `ConversationState`.
    - Núcleo de conversas com clientes, principalmente via WhatsApp, incluindo controle de auto-reply e estado da conversa (intenção atual, fluxo pendente, dados agregados).
    - `DomainEvent`, `TriggerTask`, `NotificationDelivery`, `ContactBehaviorSnapshot`.
    - Eventos de domínio ricos (mensagens, criação de agendamentos, triggers disparados, notificações enviadas) e tarefas de automação (lembretes, follow-ups, reengajamento, etc.).
    - `AssistantProfile`, `AssistantProfileIntentMode`, `AssistantProfileToneAdjustment`.
    - Configuração da persona do assistente Presencia por tenant (background, estilo de fala, princípios, ajustes por intenção e tom), integrada a LLMs.

- **Integrações externas**
    - `WhatsAppConnection`.
    - Configuração de conexões com WhatsApp Business, incluindo tokens, IDs de conta e status operacional.
    - `GoogleCalendarConnection`, `CalendarBlock`, `AutomationActivityEvent`.
    - Sincronização de agenda com Google Calendar, criação de blocos de indisponibilidade externos e registro de atividades de automação.
    - A classe `GoogleCalendarWebhookController` (`src/integrations/google/google-calendar-webhook.controller.ts`) exemplifica como webhooks do Google são tratados para manter a agenda consistente.

## Principais fluxos de negócio suportados

Em alto nível, a API suporta fluxos como:

- **Onboarding de tenant e usuários**
    - Criação de tenant, associação de usuários, definição de papéis e acessos internos.

- **Configuração de catálogo e agenda do profissional**
    - Cadastro de perfis de profissionais, endereços, serviços e disponibilidade.

- **Gestão de contatos e CRM leve**
    - Criação e atualização de contatos, estágios de relacionamento, tags e comportamento agregado.

- **Criação, alteração e cancelamento de agendamentos**
    - Fluxos de booking, re-agendamento, cancelamento e recorrência, com atualização de snapshots e status.

- **Sincronização com Google Calendar**
    - Conexão de calendários profissionais, recebimento de webhooks e atualização de `CalendarBlock` para evitar conflitos entre eventos externos e agendamentos internos.

- **Comunicação inteligente via Presencia**
    - Conversas em tempo real com clientes, lembretes de agendamento, confirmações ativas, follow-ups de feedback e campanhas de reengajamento.

- **Experiência do cliente e reputação do profissional**
    - Coleta de reviews pós-visita, gerenciamento de favoritos e notificações que estimulam retorno e relacionamento de longo prazo.

- **Billing e controle de planos**
    - Gestão de assinaturas por tenant, pagamentos e gate de funcionalidades baseado em plano/entitlement.

## Tecnologias principais

Algumas tecnologias centrais adotadas no projeto:

- **Node.js + NestJS 11** para a API HTTP/WebSocket modular.
- **Prisma** como ORM, com schema descrito em `[diagrams/agendaflow.puml](diagrams/agendaflow.puml)` e migrações versionadas.
- **PostgreSQL** como banco de dados principal.
- **Firebase Admin** para autenticação baseada em tokens (integração com `firebaseUid` em `User`).
- **OpenAI / LLMs** para capacidades de linguagem do módulo Presencia.
- **WebSockets (NestJS WebSockets / `@nestjs/platform-ws`)** para comunicação em tempo real.
- **Zod, class-validator, class-transformer** para validação e transformação de dados.
- **Ferramentas de qualidade**: ESLint, Prettier, Husky, lint-staged, commitizen, commitlint.
- **Typedoc** para geração automática da documentação do código em `docs/`.

## Posição no ecossistema interno

Dentro do ecossistema interno da empresa, o `api-agendaflow` atua como:

- **Fonte de verdade para o domínio de agendamentos, contatos e Presencia**.
- **Backend único** consumido por:
    - Aplicações cliente (web/mobile) voltadas a profissionais e clientes finais.
    - Ferramentas internas de suporte, operações, atendimento e growth.
- **Ponto central de integrações de comunicação e calendário**, concentrando integrações com WhatsApp, Google Calendar, provedores de billing e LLMs.

Qualquer sistema interno que precise manipular agenda, contatos, presença em consultas ou campanhas automáticas deve, idealmente, integrar-se a este serviço.

## Público-alvo deste documento

Este README é voltado principalmente para:

- **Desenvolvedores internos** que precisam entender:
    - O propósito institucional do Agendaflow.
    - Os domínios principais e como eles se relacionam.
    - O papel desta API dentro do ecossistema da empresa.

Ele também pode ser útil para **PMs, designers, data/analytics, suporte e operações** que desejem uma visão de alto nível dos componentes e capacidades do sistema, sem entrar em detalhes de implementação.

## Leituras recomendadas e referências

Para aprofundar aspectos específicos, recomenda-se:

- **Modelo de dados completo**
    - `[diagrams/agendaflow.puml](diagrams/agendaflow.puml)` – visão detalhada das entidades, enums e relacionamentos de banco de dados.

- **Documentação gerada do código (TypeDoc)**
    - `docs/index.html` (ou página principal equivalente) – navegação por módulos (`modules`), classes (`classes`), interfaces (`interfaces`), tipos (`types`) e funções (`functions`).

- **Módulos de persistência**
    - `src/shared/infrastructure/persistence/agenda-persistence.module.ts` – mapeamento dos repositórios Prisma globais (profissionais, serviços, agendamentos, reviews, favoritos, notificações, calendário, etc.).

- **Integração com Google Calendar**
    - `src/integrations/google/google-calendar-webhook.controller.ts` e serviços adjacentes – exemplo de fluxo de integração entre webhooks do Google e o domínio de agenda.

- **Bootstrap e configuração da API**
    - `src/main.ts` – configuração de CORS, prefixo global (`api/v1`), pipes de validação e inicialização do NestJS.

---

_Documento de uso interno. Última atualização: 03/03/2026_
