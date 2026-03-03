# Convenções do Projeto

## Módulos e camadas (o módulo tem o DDD)

O projeto está organizado por **módulo** em primeiro nível; dentro de cada módulo ficam as quatro camadas DDD:

- **shared** (`src/shared/`): código comum a todos os módulos (auth, users, common DTOs, Prisma, JWT). Não importa de `client` nem de outros módulos.
- **client** (`src/client/`): fluxos do app cliente (professionals, appointments, favorites, notifications, reviews).

Cada módulo contém:

- **model**: entidades, value objects, interfaces de repositório (domínio).
- **application**: casos de uso e orquestração (services).
- **infrastructure**: persistência, estratégias de auth (no shared).
- **presentation**: HTTP (controllers, módulos Nest), DTOs de request/response, guards, decorators.

Regra de dependência: **shared** não importa de módulo; só **módulos** importam de **shared**.

## Camada Model (domínio)

O **model** em cada módulo contém:

- **Entidades**: classes que representam conceitos do negócio (User, Professional, Appointment, Review, etc.) com identidade e regras.
- **Value objects**: objetos imutáveis sem identidade (Email, Money, AppointmentStatus).
- **Regras de domínio**: validações e invariantes nas entidades (ex.: agendamento só pode cancelar se pending/confirmed; avaliação só se appointment finalizado; rating 1–5).
- **Interfaces de repositório**: contratos de persistência (IUserRepository, IAppointmentRepository, etc.). A implementação fica na **infrastructure** (Prisma).

**Infrastructure (persistência):**

- **shared**: `PrismaService` (singleton global), `UserPrismaRepository` (implementa `IUserRepository`). Registrados em `PrismaModule`; token `USER_REPOSITORY` para injeção.
- **client**: `ProfessionalPrismaRepository`, `ServicePrismaRepository`, `AppointmentPrismaRepository`, `ReviewPrismaRepository`, `FavoritePrismaRepository`, `NotificationPrismaRepository`. Registrados em `ClientPersistenceModule`; tokens `PROFESSIONAL_REPOSITORY`, `SERVICE_REPOSITORY`, etc. para injeção.

Exemplos de regras já modeladas:

- **User**: nome não vazio; e-mail válido (Email VO).
- **Appointment**: não pode ser no passado; `canCancel()` só se pending/confirmed; `canBeReviewed()` só se finalized.
- **Review**: rating entre 1 e 5; 1 review por appointment (validado na application).
- **Service**: nome obrigatório; duração positiva; preço não negativo (Money VO).

## Imports com alias

Todos os imports internos usam o alias **`@/`** apontando para `src/`:

```ts
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { UserProfileDto } from '@/shared/presentation/common/dto/user.dto';
import { AuthModule } from '@/shared/presentation/auth/auth.module';
import { ProfessionalsService } from '@/client/application/professionals/professionals.service';
```

Não use caminhos relativos (`../`, `./`) para código dentro de `src/`.

## Documentação (TypeDoc)

A documentação da API é gerada com TypeDoc:

```bash
npm run docs
```

A saída fica em `docs/` (HTML). Use `npm run docs:watch` para regenerar ao editar.

## JSDoc por arquivo

Arquivos em `application/`, `presentation/` e `infrastructure/` (services, controllers, guards, config) devem ter um **cabeçalho JSDoc** no topo com:

- **Objetivo:** uma linha descrevendo o propósito do arquivo.
- **@module:** caminho lógico do módulo (ex.: `shared/application/auth`, `professional/presentation`).
- **@autor:** `Agendaflow <@agendaflow.com.br>`.

Exemplo:

```ts
/**
 * Serviço de autenticação e sessão (login, refresh, bootstrap).
 * @module shared/application/auth
 * @author Agendaflow <@agendaflow.com.br>
 */
```

Não é obrigatório em arquivos apenas de tipos, barrels (`index.ts`) ou scripts de seed/backfill.

## Estratégia de Git, branches e commits

O fluxo detalhado de Gitflow (branches permanentes, `feature/*`, `release/*`, `hotfix/*`), organização de branches por módulo
e convenções de mensagens de commit está documentado em:

- `docs/GITFLOW_BACKEND.md`

Consulte esse arquivo para:

- Exemplos de nomes de branch por responsabilidade/módulo (por exemplo: `feature/presencia/llm-security-guards`).
- Guia de mensagens de commit (`<tipo>(<modulo>): descrição em PT-BR`).
- Estratégia para separar/reconstruir commits quando existirem alterações grandes misturando vários módulos.
