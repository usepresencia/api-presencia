# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

### [0.0.16](https://github.com/useagendaflow/api-presencia/compare/v0.0.15...v0.0.16) (2026-08-10)

### Bug Fixes

- **whatsapp:** exclui webhook/whatsapp do prefixo /api/v1 ([8d07499](https://github.com/useagendaflow/api-presencia/commit/8d074999dbe32edb99320e3f4d85d3f5af93c8a2)), closes [#101](https://github.com/useagendaflow/api-presencia/issues/101)

### [0.0.15](https://github.com/useagendaflow/api-presencia/compare/v0.0.14...v0.0.15) (2026-07-09)

### Features

- **platform:** adiciona FirestoreService.listWorkspaces ([57709d8](https://github.com/useagendaflow/api-presencia/commit/57709d8a56682176d564a2a4d6051246a39491d8))
- **platform:** endpoint GET /platform/tenants agrega Postgres + Firestore pendente ([e7b7345](https://github.com/useagendaflow/api-presencia/commit/e7b7345fa697ef2028e40bca2088619400b74ca7))
- **platform:** endpoint GET /platform/tenants/:id/members ([6c9e41a](https://github.com/useagendaflow/api-presencia/commit/6c9e41aeb0941a911497c61fc32343e6efe92757))
- **platform:** endpoint PATCH /platform/tenants/:id/entitlement ([df4bd23](https://github.com/useagendaflow/api-presencia/commit/df4bd235d6229af1d49af01b797cd17c04b57375))

### Bug Fixes

- **platform:** guard against missing createdAt in pending workspaces ([936977b](https://github.com/useagendaflow/api-presencia/commit/936977b1cdb126cff5596601ea46428948125ae4))
- **whatsapp-activation:** trata subcode 2388001 (número já registrado em outra conta) ([5aa3bff](https://github.com/useagendaflow/api-presencia/commit/5aa3bff986a92d6a02429c1c80670621bd544dc4)), closes [#73](https://github.com/useagendaflow/api-presencia/issues/73) [#73](https://github.com/useagendaflow/api-presencia/issues/73)

### [0.0.14](https://github.com/useagendaflow/api-presencia/compare/v0.0.13...v0.0.14) (2026-07-08)

### Bug Fixes

- **presencia:** corrige erro ao salvar telefones de escalação ([7e829ea](https://github.com/useagendaflow/api-presencia/commit/7e829ea0778bb7a9979dc90a58403652f53eb566))

### [0.0.13](https://github.com/useagendaflow/api-presencia/compare/v0.0.12...v0.0.13) (2026-07-07)

### Features

- add EncryptionService (AES-256-GCM) and ENCRYPTION_KEY env ([#74](https://github.com/useagendaflow/api-presencia/issues/74)) ([367ced9](https://github.com/useagendaflow/api-presencia/commit/367ced9f1e2f59859023876e294c01339640376c))
- add POST /whatsapp/connections/:id/refresh endpoint ([#81](https://github.com/useagendaflow/api-presencia/issues/81)) ([9742d90](https://github.com/useagendaflow/api-presencia/commit/9742d90011afc70d3c8ae4bcae67998b4ab03d56))
- add WhatsAppActivationService orchestrating register and health ([#78](https://github.com/useagendaflow/api-presencia/issues/78)) ([5134a0f](https://github.com/useagendaflow/api-presencia/commit/5134a0fca0eedeb3d96449ceaed6971509f561f0))
- add WhatsAppHealthMapper with real health_status fixtures ([#76](https://github.com/useagendaflow/api-presencia/issues/76)) ([8e9cc81](https://github.com/useagendaflow/api-presencia/commit/8e9cc814f4237b88bc28f5c08f8a580a6c1c4781))
- refresh WhatsApp health on Meta account state webhooks ([#82](https://github.com/useagendaflow/api-presencia/issues/82)) ([fc99e3b](https://github.com/useagendaflow/api-presencia/commit/fc99e3b014f658ec26a1b4b961a25da7f3af46c9))
- **whatsapp-activation:** adiciona MetaWhatsAppClient, wrapper da Graph API ([#77](https://github.com/useagendaflow/api-presencia/issues/77)) ([8675cc6](https://github.com/useagendaflow/api-presencia/commit/8675cc643d15b63d08189423da1573b5b0d3e23b))
- **whatsapp-activation:** colunas de health, discriminador provider e métodos de repositório ([#75](https://github.com/useagendaflow/api-presencia/issues/75)) ([c3045e4](https://github.com/useagendaflow/api-presencia/commit/c3045e41b0628a625704dae6e2c80fb4c290239b))
- wire activation service into WhatsApp connect flows ([#80](https://github.com/useagendaflow/api-presencia/issues/80)) ([d728e8f](https://github.com/useagendaflow/api-presencia/commit/d728e8fc2ecc08539de50d0e48ff45d1eb1ea4c5))

### Bug Fixes

- **chat:** valida janela de 24h e aceita template no envio manual ([#88](https://github.com/useagendaflow/api-presencia/issues/88)) ([c55d25b](https://github.com/useagendaflow/api-presencia/commit/c55d25b069a2950d9df746a8d27a7640fd8e9447))
- corrige caminho do import de whatsapp-health.types no MetaWhatsAppClient ([#79](https://github.com/useagendaflow/api-presencia/issues/79)) ([3ccc24e](https://github.com/useagendaflow/api-presencia/commit/3ccc24e44ca2f23b492faedb96f634ff644acb3f))
- **whatsapp-activation:** correções da revisão final de branch ([#83](https://github.com/useagendaflow/api-presencia/issues/83)) ([8356981](https://github.com/useagendaflow/api-presencia/commit/83569819f9603afb6bb8946c4d330b85392309c6))

### [0.0.12](https://github.com/useagendaflow/api-presencia/compare/v0.0.11...v0.0.12) (2026-07-06)

### [0.0.11](https://github.com/useagendaflow/api-presencia/compare/v0.0.10...v0.0.11) (2026-07-03)

### Bug Fixes

- **auth:** create support profile for platform users in client tenants ([ed5d884](https://github.com/useagendaflow/api-presencia/commit/ed5d8848365c8cbf0609bbff5b65c1b50fe4c17a))

### [0.0.10](https://github.com/useagendaflow/api-presencia/compare/v0.0.9...v0.0.10) (2026-07-02)

### Bug Fixes

- **ci:** port working project-automation workflow from web-presencia ([e952eab](https://github.com/useagendaflow/api-presencia/commit/e952eabb4b46621b03f7a601189d0848d06ec918))
- **whatsapp:** restore embedded_signup value in WhatsAppConnectionType enum ([202ead1](https://github.com/useagendaflow/api-presencia/commit/202ead115fb0803e37d087e5876bdedfa41ed53a))
- **whatsapp:** validate webhook signature with META_APP_SECRET ([e5b3aff](https://github.com/useagendaflow/api-presencia/commit/e5b3aff35eed18ec90f9d0ee642bd22e588ca48f))

### [0.0.9](https://github.com/useagendaflow/api-presencia/compare/v0.0.8...v0.0.9) (2026-06-30)

### Bug Fixes

- adiciona redirect_uri na troca de code por access_token (Meta OAuth) ([9511744](https://github.com/useagendaflow/api-presencia/commit/95117441228893ebf17bbae6163a03831b585fc0)), closes [#9](https://github.com/useagendaflow/api-presencia/issues/9)
- **ci:** busca PROJECT_ID via GraphQL no project-automation ([00f5f87](https://github.com/useagendaflow/api-presencia/commit/00f5f87f2228fe16c41428ce2375d9efc9fe3ec4))

### [0.0.8](https://github.com/useagendaflow/api-presencia/compare/v0.0.7...v0.0.8) (2026-06-17)

### Features

- **chat:** add POST /conversation/by-contact/:contactId endpoint ([70b5dbd](https://github.com/useagendaflow/api-presencia/commit/70b5dbd816a402082b47173f27f5220f2da2c4a6))

### Bug Fixes

- **auth:** internal users now see all tenants in createSession ([e2b775f](https://github.com/useagendaflow/api-presencia/commit/e2b775f81bc228039025b3662f1363a8d37cba7b))

### [0.0.7](https://github.com/useagendaflow/api-presencia/compare/v0.0.6...v0.0.7) (2026-06-16)

### Bug Fixes

- **cd:** healthcheck valida a própria API (API_DOMAIN + /api/v1/health) ([878251d](https://github.com/useagendaflow/api-presencia/commit/878251de0d8b6530da9e7e1a78a2160028d46398))

### 0.0.6 (2026-06-16)

### Features

- **api:** módulos professional, client e platform ([af858fe](https://github.com/useagendaflow/api-agendaflow/commit/af858fec3ee762cddd604610fa7865a53a9c2027))
- **auth:** adiciona POST /auth/setup-password para primeiro login do web ([bcbdd94](https://github.com/useagendaflow/api-agendaflow/commit/bcbdd94d9b280ff5e3f1daecfdc8ca725489156c))
- **auth:** integrate firestore service to read remote onboarding data ([548f6b7](https://github.com/useagendaflow/api-agendaflow/commit/548f6b73d61dfa9ea01b6608f45e444f1a1adcc5))
- **auth:** valida claim platformRole com zod e centraliza schema ([b1d5f42](https://github.com/useagendaflow/api-agendaflow/commit/b1d5f4267939b36b3e9ffdd9760522280ff03263))
- **core:** add global HTTP exception filter ([e2eb6a1](https://github.com/useagendaflow/api-agendaflow/commit/e2eb6a1de979433a4180298f73951c66aa299014))
- **database:** prisma seeds e scripts (backfill) ([402119b](https://github.com/useagendaflow/api-agendaflow/commit/402119b08a81e62a706f6cfb187769ec8d9f5059))
- **db:** add disabled guard categories and WhatsApp token expiry schema ([442a933](https://github.com/useagendaflow/api-agendaflow/commit/442a9331ed1620b3ec99a197088c63fa191d7ba6))
- **db:** enhance behavior snapshots and audit logs ([4ab4777](https://github.com/useagendaflow/api-agendaflow/commit/4ab4777d1a06027efe41b146feef3a9a7153ad17))
- **diagram:** puml v2 ([247cabc](https://github.com/useagendaflow/api-agendaflow/commit/247cabc186f7d1c2f7733036132098b302adab26))
- **escalation:** support multiple supervisors and broadcast notifications ([9513e83](https://github.com/useagendaflow/api-agendaflow/commit/9513e83c39b8dcc484c0d55290f7bf16f191784c))
- **github:** add auto-label workflow to apply type label from PR title ([5ab3f3b](https://github.com/useagendaflow/api-agendaflow/commit/5ab3f3bf32bbb6b093e246de689dd7b4b8722fcd))
- **github:** add issue templates (bug, feature, task) with required metadata fields ([ce1dd7b](https://github.com/useagendaflow/api-agendaflow/commit/ce1dd7bd816e535cef5a106a22ddbf10fc92efda))
- **github:** add PR metadata check workflow (assignee, milestone, label required) ([55cd2f8](https://github.com/useagendaflow/api-agendaflow/commit/55cd2f8174affec922f8e1759a113970fc8a0318))
- **github:** add project automation workflow to track PRs and issues in kanban ([fea9185](https://github.com/useagendaflow/api-agendaflow/commit/fea91854e8ff04ea64ed11e9b01e8278b51a057b))
- **google:** oauth, webhook e sync do Calendar ([26cda2b](https://github.com/useagendaflow/api-agendaflow/commit/26cda2ba8eebcd809c99c391234f7756f7025247))
- **guards:** implement factual grounding service and refine post-LLM security ([460a84b](https://github.com/useagendaflow/api-agendaflow/commit/460a84b139a980ffc6d4a8eb65ec12a490a12a75))
- **meta:** add Facebook data deletion compliance webhook ([27232c6](https://github.com/useagendaflow/api-agendaflow/commit/27232c6898c4c1f1d7d995f4e3abec6e1f767ef6))
- **platform:** adiciona GET /platform/users/:uid/tenants para o ui-admin ([5f4f337](https://github.com/useagendaflow/api-agendaflow/commit/5f4f3371ceb6e773b9a4052136b97d638112ee46))
- **policy:** harden policy service with write-through cache and audit diffing ([562271e](https://github.com/useagendaflow/api-agendaflow/commit/562271ecccee192687165f95c0f8b6a96f563630))
- **presencia:** add admin controllers, websocket gateway and module wiring ([f0b7b61](https://github.com/useagendaflow/api-agendaflow/commit/f0b7b611b518e54e434ab132c7bb8bc68830061d))
- **presencia:** add content guards and input sanitization layer ([c77bdf7](https://github.com/useagendaflow/api-agendaflow/commit/c77bdf750c98b4cb0dc25584dc5d3d9b48ad64aa))
- **presencia:** add escalation detector, orchestrator and admin notifications ([89d1100](https://github.com/useagendaflow/api-agendaflow/commit/89d11008722906db1a1b23b73346b727ff30f034))
- **presencia:** define domain types for conversations, policies and events ([e61dc4d](https://github.com/useagendaflow/api-agendaflow/commit/e61dc4dd597394d7b11661915d93ed375398b48d))
- **presencia:** engine, eventos, guards, tools e API/ws ([f5730ae](https://github.com/useagendaflow/api-agendaflow/commit/f5730ae9c723dcee2fb5a8d3fd94db71f948cfc1))
- **presencia:** guard regex hardening and per-tenant category disabling ([b6f9549](https://github.com/useagendaflow/api-agendaflow/commit/b6f95497a3abbdcdf54ddf34f5cc36816a680eb1))
- **presencia:** implement ai orchestration with prompt builder, tools executor and history ([b813b88](https://github.com/useagendaflow/api-agendaflow/commit/b813b88b86e4e75b676a5890ba774a420a6fd07c))
- **presencia:** prompt injection hardening and sanitize-tenant-text util ([e639080](https://github.com/useagendaflow/api-agendaflow/commit/e6390803d79b02b2fd7fe560a6e4960c0b6dc975))
- **presencia:** update prompt builder and tool schemas for policy hardening ([f78c7e0](https://github.com/useagendaflow/api-agendaflow/commit/f78c7e01180b55d73e522f8da5883d00437091d9))
- **presencia:** WhatsApp token expiry tracking and renewal event listener ([10f7cd9](https://github.com/useagendaflow/api-agendaflow/commit/10f7cd9c900c152922b238217c27ba92517bfa31))
- **prisma:** add presencia policies, escalation tracking and workspace migrations ([26576f4](https://github.com/useagendaflow/api-agendaflow/commit/26576f4fe7ea8f1470c55b81c9777e0fa1e683c4))
- **provisioning:** configura a lógica de cadastro de usuário no primeiro login ([9d186ae](https://github.com/useagendaflow/api-agendaflow/commit/9d186aefc63028768b682766bacb82913e4accd9))
- **shared:** core (auth, guards, persistência e utilitários) ([ec5eb03](https://github.com/useagendaflow/api-agendaflow/commit/ec5eb03906329a3a0e9a8ed4b6af37b7b4abcde6))
- **shared:** core auth/guards, env schema e persistência ([3e1cb9e](https://github.com/useagendaflow/api-agendaflow/commit/3e1cb9e79d39b273fff099d63df9ec9dd8b84c45))
- **whatsapp:** add channel provider, byoa connection flow and meta webhooks ([61271fb](https://github.com/useagendaflow/api-agendaflow/commit/61271fb71bd8d04fe6d7863721b989398d048c19))
- **whatsapp:** refine connection management and webhook handling ([0708006](https://github.com/useagendaflow/api-agendaflow/commit/0708006ed7b2457c21ee134f77c701102abeb704))

### Bug Fixes

- **ai:** catch Anthropic API errors in ClaudeProvider to prevent SDK error leakage ([1894e55](https://github.com/useagendaflow/api-agendaflow/commit/1894e559c8b31157984dffc2ef2a4e4aea3ede29))
- **auth:** autoriza rotas admin da presencia por role e barra INTERNAL_BILLING ([37d7b7e](https://github.com/useagendaflow/api-agendaflow/commit/37d7b7e26214f17d86af08ab9619d41cedb7845c))
- **auth:** mapeia erros do Firebase em setup-password para 400/403 ([fb50dfe](https://github.com/useagendaflow/api-agendaflow/commit/fb50dfe5622004ff9fc71f333534eacf61c40ffe))
- **auth:** restore platform user bypass in TenantIsolationGuard with SUPPORT fallback ([ac0ecec](https://github.com/useagendaflow/api-agendaflow/commit/ac0ecec10c172fecefe77268155e16c2ffa7af31))
- **auth:** use create+catch for isNewRecord detection and narrow outer catch to Firebase errors only ([9b29761](https://github.com/useagendaflow/api-agendaflow/commit/9b29761dd39382c4005e70bab71968c5a7f6bb72))
- **auth:** warn at startup when CLAIM_SESSION_SECRET unset in development ([c9755a1](https://github.com/useagendaflow/api-agendaflow/commit/c9755a1a7977200ca027bc9dd06030ca1a34c0de))
- **build:** ajuste de configuração prisma ([fd6fd02](https://github.com/useagendaflow/api-agendaflow/commit/fd6fd02f7f3cc6cf2cdb046fb9ae9c5ddd722496))
- **build:** ajuste de env ([13e804d](https://github.com/useagendaflow/api-agendaflow/commit/13e804d524e276c669b5e087215b7bf46a5452fa))
- **build:** ajuste prisma para build em producao ([0e4bc76](https://github.com/useagendaflow/api-agendaflow/commit/0e4bc769f6307dbf46236b500f524eac305d5dbe))
- **cache:** prevent subscribe listener leak and make incrWithTtl atomic via Lua script ([f2d6b77](https://github.com/useagendaflow/api-agendaflow/commit/f2d6b77cf8e65c4bef98b81270260cee9afa3601))
- **cd:** healthcheck valida a própria API (API_DOMAIN + /api/v1/health) ([878251d](https://github.com/useagendaflow/api-agendaflow/commit/878251de0d8b6530da9e7e1a78a2160028d46398))
- **ci:** ajuste de ci build ([78651f4](https://github.com/useagendaflow/api-agendaflow/commit/78651f4bec987a12d73fa141138570640f551322))
- **ci:** ajuste lint ([3dd63ef](https://github.com/useagendaflow/api-agendaflow/commit/3dd63efa2917536cabd7c6f7f6d273ccbbe1fdad))
- **core:** standardize error handling and structured logging ([3d66454](https://github.com/useagendaflow/api-agendaflow/commit/3d66454feeecd1eae56488dd86613b2bf51cc48c))
- **db:** ajuste variaveis de ambientes do prisma config ([eee9f49](https://github.com/useagendaflow/api-agendaflow/commit/eee9f49a265b71df8d823b14283e6dda9abde51c))
- **docker:** disable Redis AOF persistence for cache-only workload ([61ea54d](https://github.com/useagendaflow/api-agendaflow/commit/61ea54d7e67b339f5a9a6e1f9d553a44cc3bad1a))
- **dockerfile:** ajuste dockerfile, buildando sem generate ([3b894da](https://github.com/useagendaflow/api-agendaflow/commit/3b894da36e6c8ed1fda8b9583e48726edc562c10))
- **lint:** replace unsafe any casts with typed assertions and remove unused variable ([788c592](https://github.com/useagendaflow/api-agendaflow/commit/788c59223ff85ec3677db4ae0eb5a6c413ef85d6))
- **permkey:** normalizacao de perma key que fica em linha unica na VPS ([b83e7d5](https://github.com/useagendaflow/api-agendaflow/commit/b83e7d51a2a9688c82c7feb1d50234a4933165a9))
- **presencia:** adiciona FirebaseAuthGuard nas rotas admin de policies e escalations ([4338568](https://github.com/useagendaflow/api-agendaflow/commit/4338568f5fbe7d85492c08214edf192d010ed81d))
- **presencia:** ajuste assistant_tone_value e assistanttone ([eac68ff](https://github.com/useagendaflow/api-agendaflow/commit/eac68ff8978aa2b5e75055c3891358990427167a))
- **presencia:** provisiona política default no tenant.provisioned ([6587ab1](https://github.com/useagendaflow/api-agendaflow/commit/6587ab10d22ac1cef3c5eb4af4454cd8ee0c184c))
- **presencia:** remove toggles de content policy e corrige rotas admin ([c9b0075](https://github.com/useagendaflow/api-agendaflow/commit/c9b0075d165d872fdcaf1b018242040db44d79b8))
- **presencia:** usa eventos REQUEST\_\* no GuardLoggingInterceptor ([3ae9023](https://github.com/useagendaflow/api-agendaflow/commit/3ae9023b08eec9ccb367b5140cf034d41ba50a73))
- **security:** restore bare 'ignore the above' detection in prompt injection filter ([f73ef1c](https://github.com/useagendaflow/api-agendaflow/commit/f73ef1cfa6813f160ccbd6238b3798e12d18a4d0))
- **tsconfig:** add explicit rootDir to satisfy TypeScript 6 requirement ([334216a](https://github.com/useagendaflow/api-agendaflow/commit/334216a11694a450cb1f612725ab6aa4d46e1194))
- **tsconfig:** move tsBuildInfoFile into dist to fix nest start --watch missing dist/main ([9243093](https://github.com/useagendaflow/api-agendaflow/commit/9243093a40d4f6a7e2a64394c2dba8e7c9613d74))
- **tsconfig:** remove deprecated baseUrl, use explicit paths prefix ([bc7364d](https://github.com/useagendaflow/api-agendaflow/commit/bc7364d7b9c340979afef3fb04c68d080c007289))
- **tsconfig:** remove deprecated moduleResolution and normalize module casing ([051d34a](https://github.com/useagendaflow/api-agendaflow/commit/051d34a0331f4da62b70145c75cad940eb41c5fc))
- **typesafe:** correcao de lint, tipagem any e varaiveis não usadas no projeto ([22b3069](https://github.com/useagendaflow/api-agendaflow/commit/22b30693a31d49ac60872dd6f2f7281013caf4c8))
- **utils:** improve phone normalization and security regexes ([5da161b](https://github.com/useagendaflow/api-agendaflow/commit/5da161bbe2dd73cc3a2c7e61409d5f7f8b95dcc7))
- **webhook:** throw InternalServerErrorException in deauthorize when META_APP_SECRET unset ([6eec003](https://github.com/useagendaflow/api-agendaflow/commit/6eec00398791b2dc3a4132ee77b3d9d47afbeb4c))

### 0.0.6 (2026-06-16)

### Features

- **api:** módulos professional, client e platform ([af858fe](https://github.com/useagendaflow/api-presencia/commit/af858fec3ee762cddd604610fa7865a53a9c2027))
- **auth:** adiciona POST /auth/setup-password para primeiro login do web ([bcbdd94](https://github.com/useagendaflow/api-presencia/commit/bcbdd94d9b280ff5e3f1daecfdc8ca725489156c))
- **auth:** integrate firestore service to read remote onboarding data ([548f6b7](https://github.com/useagendaflow/api-presencia/commit/548f6b73d61dfa9ea01b6608f45e444f1a1adcc5))
- **auth:** valida claim platformRole com zod e centraliza schema ([b1d5f42](https://github.com/useagendaflow/api-presencia/commit/b1d5f4267939b36b3e9ffdd9760522280ff03263))
- **core:** add global HTTP exception filter ([e2eb6a1](https://github.com/useagendaflow/api-presencia/commit/e2eb6a1de979433a4180298f73951c66aa299014))
- **database:** prisma seeds e scripts (backfill) ([402119b](https://github.com/useagendaflow/api-presencia/commit/402119b08a81e62a706f6cfb187769ec8d9f5059))
- **db:** add disabled guard categories and WhatsApp token expiry schema ([442a933](https://github.com/useagendaflow/api-presencia/commit/442a9331ed1620b3ec99a197088c63fa191d7ba6))
- **db:** enhance behavior snapshots and audit logs ([4ab4777](https://github.com/useagendaflow/api-presencia/commit/4ab4777d1a06027efe41b146feef3a9a7153ad17))
- **diagram:** puml v2 ([247cabc](https://github.com/useagendaflow/api-presencia/commit/247cabc186f7d1c2f7733036132098b302adab26))
- **escalation:** support multiple supervisors and broadcast notifications ([9513e83](https://github.com/useagendaflow/api-presencia/commit/9513e83c39b8dcc484c0d55290f7bf16f191784c))
- **github:** add auto-label workflow to apply type label from PR title ([5ab3f3b](https://github.com/useagendaflow/api-presencia/commit/5ab3f3bf32bbb6b093e246de689dd7b4b8722fcd))
- **github:** add issue templates (bug, feature, task) with required metadata fields ([ce1dd7b](https://github.com/useagendaflow/api-presencia/commit/ce1dd7bd816e535cef5a106a22ddbf10fc92efda))
- **github:** add PR metadata check workflow (assignee, milestone, label required) ([55cd2f8](https://github.com/useagendaflow/api-presencia/commit/55cd2f8174affec922f8e1759a113970fc8a0318))
- **github:** add project automation workflow to track PRs and issues in kanban ([fea9185](https://github.com/useagendaflow/api-presencia/commit/fea91854e8ff04ea64ed11e9b01e8278b51a057b))
- **google:** oauth, webhook e sync do Calendar ([26cda2b](https://github.com/useagendaflow/api-presencia/commit/26cda2ba8eebcd809c99c391234f7756f7025247))
- **guards:** implement factual grounding service and refine post-LLM security ([460a84b](https://github.com/useagendaflow/api-presencia/commit/460a84b139a980ffc6d4a8eb65ec12a490a12a75))
- **meta:** add Facebook data deletion compliance webhook ([27232c6](https://github.com/useagendaflow/api-presencia/commit/27232c6898c4c1f1d7d995f4e3abec6e1f767ef6))
- **platform:** adiciona GET /platform/users/:uid/tenants para o ui-admin ([5f4f337](https://github.com/useagendaflow/api-presencia/commit/5f4f3371ceb6e773b9a4052136b97d638112ee46))
- **policy:** harden policy service with write-through cache and audit diffing ([562271e](https://github.com/useagendaflow/api-presencia/commit/562271ecccee192687165f95c0f8b6a96f563630))
- **presencia:** add admin controllers, websocket gateway and module wiring ([f0b7b61](https://github.com/useagendaflow/api-presencia/commit/f0b7b611b518e54e434ab132c7bb8bc68830061d))
- **presencia:** add content guards and input sanitization layer ([c77bdf7](https://github.com/useagendaflow/api-presencia/commit/c77bdf750c98b4cb0dc25584dc5d3d9b48ad64aa))
- **presencia:** add escalation detector, orchestrator and admin notifications ([89d1100](https://github.com/useagendaflow/api-presencia/commit/89d11008722906db1a1b23b73346b727ff30f034))
- **presencia:** define domain types for conversations, policies and events ([e61dc4d](https://github.com/useagendaflow/api-presencia/commit/e61dc4dd597394d7b11661915d93ed375398b48d))
- **presencia:** engine, eventos, guards, tools e API/ws ([f5730ae](https://github.com/useagendaflow/api-presencia/commit/f5730ae9c723dcee2fb5a8d3fd94db71f948cfc1))
- **presencia:** guard regex hardening and per-tenant category disabling ([b6f9549](https://github.com/useagendaflow/api-presencia/commit/b6f95497a3abbdcdf54ddf34f5cc36816a680eb1))
- **presencia:** implement ai orchestration with prompt builder, tools executor and history ([b813b88](https://github.com/useagendaflow/api-presencia/commit/b813b88b86e4e75b676a5890ba774a420a6fd07c))
- **presencia:** prompt injection hardening and sanitize-tenant-text util ([e639080](https://github.com/useagendaflow/api-presencia/commit/e6390803d79b02b2fd7fe560a6e4960c0b6dc975))
- **presencia:** update prompt builder and tool schemas for policy hardening ([f78c7e0](https://github.com/useagendaflow/api-presencia/commit/f78c7e01180b55d73e522f8da5883d00437091d9))
- **presencia:** WhatsApp token expiry tracking and renewal event listener ([10f7cd9](https://github.com/useagendaflow/api-presencia/commit/10f7cd9c900c152922b238217c27ba92517bfa31))
- **prisma:** add presencia policies, escalation tracking and workspace migrations ([26576f4](https://github.com/useagendaflow/api-presencia/commit/26576f4fe7ea8f1470c55b81c9777e0fa1e683c4))
- **provisioning:** configura a lógica de cadastro de usuário no primeiro login ([9d186ae](https://github.com/useagendaflow/api-presencia/commit/9d186aefc63028768b682766bacb82913e4accd9))
- **shared:** core (auth, guards, persistência e utilitários) ([ec5eb03](https://github.com/useagendaflow/api-presencia/commit/ec5eb03906329a3a0e9a8ed4b6af37b7b4abcde6))
- **shared:** core auth/guards, env schema e persistência ([3e1cb9e](https://github.com/useagendaflow/api-presencia/commit/3e1cb9e79d39b273fff099d63df9ec9dd8b84c45))
- **whatsapp:** add channel provider, byoa connection flow and meta webhooks ([61271fb](https://github.com/useagendaflow/api-presencia/commit/61271fb71bd8d04fe6d7863721b989398d048c19))
- **whatsapp:** refine connection management and webhook handling ([0708006](https://github.com/useagendaflow/api-presencia/commit/0708006ed7b2457c21ee134f77c701102abeb704))

### Bug Fixes

- **ai:** catch Anthropic API errors in ClaudeProvider to prevent SDK error leakage ([1894e55](https://github.com/useagendaflow/api-presencia/commit/1894e559c8b31157984dffc2ef2a4e4aea3ede29))
- **auth:** autoriza rotas admin da presencia por role e barra INTERNAL_BILLING ([37d7b7e](https://github.com/useagendaflow/api-presencia/commit/37d7b7e26214f17d86af08ab9619d41cedb7845c))
- **auth:** mapeia erros do Firebase em setup-password para 400/403 ([fb50dfe](https://github.com/useagendaflow/api-presencia/commit/fb50dfe5622004ff9fc71f333534eacf61c40ffe))
- **auth:** restore platform user bypass in TenantIsolationGuard with SUPPORT fallback ([ac0ecec](https://github.com/useagendaflow/api-presencia/commit/ac0ecec10c172fecefe77268155e16c2ffa7af31))
- **auth:** use create+catch for isNewRecord detection and narrow outer catch to Firebase errors only ([9b29761](https://github.com/useagendaflow/api-presencia/commit/9b29761dd39382c4005e70bab71968c5a7f6bb72))
- **auth:** warn at startup when CLAIM_SESSION_SECRET unset in development ([c9755a1](https://github.com/useagendaflow/api-presencia/commit/c9755a1a7977200ca027bc9dd06030ca1a34c0de))
- **build:** ajuste de configuração prisma ([fd6fd02](https://github.com/useagendaflow/api-presencia/commit/fd6fd02f7f3cc6cf2cdb046fb9ae9c5ddd722496))
- **build:** ajuste de env ([13e804d](https://github.com/useagendaflow/api-presencia/commit/13e804d524e276c669b5e087215b7bf46a5452fa))
- **build:** ajuste prisma para build em producao ([0e4bc76](https://github.com/useagendaflow/api-presencia/commit/0e4bc769f6307dbf46236b500f524eac305d5dbe))
- **cache:** prevent subscribe listener leak and make incrWithTtl atomic via Lua script ([f2d6b77](https://github.com/useagendaflow/api-presencia/commit/f2d6b77cf8e65c4bef98b81270260cee9afa3601))
- **ci:** ajuste de ci build ([78651f4](https://github.com/useagendaflow/api-presencia/commit/78651f4bec987a12d73fa141138570640f551322))
- **ci:** ajuste lint ([3dd63ef](https://github.com/useagendaflow/api-presencia/commit/3dd63efa2917536cabd7c6f7f6d273ccbbe1fdad))
- **core:** standardize error handling and structured logging ([3d66454](https://github.com/useagendaflow/api-presencia/commit/3d66454feeecd1eae56488dd86613b2bf51cc48c))
- **db:** ajuste variaveis de ambientes do prisma config ([eee9f49](https://github.com/useagendaflow/api-presencia/commit/eee9f49a265b71df8d823b14283e6dda9abde51c))
- **docker:** disable Redis AOF persistence for cache-only workload ([61ea54d](https://github.com/useagendaflow/api-presencia/commit/61ea54d7e67b339f5a9a6e1f9d553a44cc3bad1a))
- **dockerfile:** ajuste dockerfile, buildando sem generate ([3b894da](https://github.com/useagendaflow/api-presencia/commit/3b894da36e6c8ed1fda8b9583e48726edc562c10))
- **lint:** replace unsafe any casts with typed assertions and remove unused variable ([788c592](https://github.com/useagendaflow/api-presencia/commit/788c59223ff85ec3677db4ae0eb5a6c413ef85d6))
- **permkey:** normalizacao de perma key que fica em linha unica na VPS ([b83e7d5](https://github.com/useagendaflow/api-presencia/commit/b83e7d51a2a9688c82c7feb1d50234a4933165a9))
- **presencia:** adiciona FirebaseAuthGuard nas rotas admin de policies e escalations ([4338568](https://github.com/useagendaflow/api-presencia/commit/4338568f5fbe7d85492c08214edf192d010ed81d))
- **presencia:** ajuste assistant_tone_value e assistanttone ([eac68ff](https://github.com/useagendaflow/api-presencia/commit/eac68ff8978aa2b5e75055c3891358990427167a))
- **presencia:** provisiona política default no tenant.provisioned ([6587ab1](https://github.com/useagendaflow/api-presencia/commit/6587ab10d22ac1cef3c5eb4af4454cd8ee0c184c))
- **presencia:** remove toggles de content policy e corrige rotas admin ([c9b0075](https://github.com/useagendaflow/api-presencia/commit/c9b0075d165d872fdcaf1b018242040db44d79b8))
- **presencia:** usa eventos REQUEST\_\* no GuardLoggingInterceptor ([3ae9023](https://github.com/useagendaflow/api-presencia/commit/3ae9023b08eec9ccb367b5140cf034d41ba50a73))
- **security:** restore bare 'ignore the above' detection in prompt injection filter ([f73ef1c](https://github.com/useagendaflow/api-presencia/commit/f73ef1cfa6813f160ccbd6238b3798e12d18a4d0))
- **tsconfig:** add explicit rootDir to satisfy TypeScript 6 requirement ([334216a](https://github.com/useagendaflow/api-presencia/commit/334216a11694a450cb1f612725ab6aa4d46e1194))
- **tsconfig:** move tsBuildInfoFile into dist to fix nest start --watch missing dist/main ([9243093](https://github.com/useagendaflow/api-presencia/commit/9243093a40d4f6a7e2a64394c2dba8e7c9613d74))
- **tsconfig:** remove deprecated baseUrl, use explicit paths prefix ([bc7364d](https://github.com/useagendaflow/api-presencia/commit/bc7364d7b9c340979afef3fb04c68d080c007289))
- **tsconfig:** remove deprecated moduleResolution and normalize module casing ([051d34a](https://github.com/useagendaflow/api-presencia/commit/051d34a0331f4da62b70145c75cad940eb41c5fc))
- **typesafe:** correcao de lint, tipagem any e varaiveis não usadas no projeto ([22b3069](https://github.com/useagendaflow/api-presencia/commit/22b30693a31d49ac60872dd6f2f7281013caf4c8))
- **utils:** improve phone normalization and security regexes ([5da161b](https://github.com/useagendaflow/api-presencia/commit/5da161bbe2dd73cc3a2c7e61409d5f7f8b95dcc7))
- **webhook:** throw InternalServerErrorException in deauthorize when META_APP_SECRET unset ([6eec003](https://github.com/useagendaflow/api-presencia/commit/6eec00398791b2dc3a4132ee77b3d9d47afbeb4c))
