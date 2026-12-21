# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

### [0.0.68](https://github.com/usepresencia/api-presencia/compare/v0.0.67...v0.0.68) (2026-12-21)

### Features

- **platform:** adiciona o plano Enterprise ([24d5080](https://github.com/usepresencia/api-presencia/commit/24d5080562f66c2be5d4492a3953114ecf3792b2))

### [0.0.67](https://github.com/usepresencia/api-presencia/compare/v0.0.66...v0.0.67) (2026-11-17)

### Bug Fixes

- **platform:** deixa o Nest montar o cliente de provisionamento do Kontal ([89ad3e8](https://github.com/usepresencia/api-presencia/commit/89ad3e854927444e6e28b0f4125f1243d4becef7))

### [0.0.66](https://github.com/usepresencia/api-presencia/compare/v0.0.65...v0.0.66) (2026-11-17)

### Features

- **auth:** informa na sessão se o usuário tem acesso ao Kontal ([c5f27e3](https://github.com/usepresencia/api-presencia/commit/c5f27e3e694c8aca8d2dfc88a67a1eba7f2b78b6))

### Bug Fixes

- **auth:** dá sessão sem empresas ao convidado só do Kontal e preserva as claims na ativação ([082b69e](https://github.com/usepresencia/api-presencia/commit/082b69e5ff6b0c0b5e78443cf4420b906957563d))

### [0.0.65](https://github.com/usepresencia/api-presencia/compare/v0.0.64...v0.0.65) (2026-11-17)

### Features

- **platform:** adiciona o plano Kontal e cria a empresa no cadastro do cliente ([2b74a38](https://github.com/usepresencia/api-presencia/commit/2b74a3800709d3e218664229fe414c9f0e0ecb08))
- **platform:** usa os papéis do Kontal ao adicionar usuários em clientes do plano Kontal ([ddf1a94](https://github.com/usepresencia/api-presencia/commit/ddf1a9481384b0d2372758f74212e9235dac483a))

### [0.0.64](https://github.com/usepresencia/api-presencia/compare/v0.0.63...v0.0.64) (2026-10-13)

### Features

- **platform:** move a client to an existing account by email ([a54e537](https://github.com/usepresencia/api-presencia/commit/a54e537737d623629239488a31df7ad4002b8cd0))

### [0.0.63](https://github.com/usepresencia/api-presencia/compare/v0.0.62...v0.0.63) (2026-10-13)

### Features

- **platform:** edit client business, plan and owner data ([ca26fda](https://github.com/usepresencia/api-presencia/commit/ca26fda0401babddc8447ee8ee8f1ec0bc9d31a1))

### [0.0.62](https://github.com/usepresencia/api-presencia/compare/v0.0.61...v0.0.62) (2026-10-13)

### Features

- **auth:** generate tenant slug on first login ([3cb211a](https://github.com/usepresencia/api-presencia/commit/3cb211a4398c15ff9f6d476508d4e49a87a95b52))
- **errors:** return stable code and correlationId on error responses ([608a453](https://github.com/usepresencia/api-presencia/commit/608a453f5e99078ad4b75c6d204f0e0e17a23af5))
- **logging:** add x-correlation-id middleware ([d0f88cb](https://github.com/usepresencia/api-presencia/commit/d0f88cb59d6aaf812a7eb550094f8e97ac2ff8e1))
- **logging:** write 5xx errors to Firestore logs for the admin ([6bd8e59](https://github.com/usepresencia/api-presencia/commit/6bd8e59f4e41aff488435e45dff240620301942e))
- **maintenance:** add clientes e usuarios production migration ([56e49f2](https://github.com/usepresencia/api-presencia/commit/56e49f2d03981968d63a5ec3ab99099a4448cf1d))
- **platform:** add Firestore writes and Firebase account helpers ([3eb98dd](https://github.com/usepresencia/api-presencia/commit/3eb98dd08f5184af9949cbcd8213887457076fa2))
- **platform:** limit tenant support access to admin and support staff ([5f19725](https://github.com/usepresencia/api-presencia/commit/5f1972512d96c8c0a0166cb0bb4a0b46d2d39bd2))
- **platform:** manage tenant members from the admin ([be8530b](https://github.com/usepresencia/api-presencia/commit/be8530b8dca7a7e80f0c16582b7301e2bfe555a7))
- **platform:** provision tenants immediately from the admin ([bcf915b](https://github.com/usepresencia/api-presencia/commit/bcf915b0ad9e65421d30c2bd4fae381b734a0401))
- **platform:** restrict platform routes to admin and support staff ([becc2e3](https://github.com/usepresencia/api-presencia/commit/becc2e3bf02b1bebc2dc00d5670f35ceb931b4ba))
- **tenants:** add tenant slug generator ([0b4004e](https://github.com/usepresencia/api-presencia/commit/0b4004ea28d50bdbd777b4c2b126f2cc327ab0a2))

### Bug Fixes

- **platform:** address review findings on members, staff profiles and migration ([a90d717](https://github.com/usepresencia/api-presencia/commit/a90d71769614ca5d474b0547102499b7474b259b))

### [0.0.61](https://github.com/usepresencia/api-presencia/compare/v0.0.60...v0.0.61) (2026-09-28)

### Features

- **agenda:** adiciona agendaToInstant, inverso de agendaNow ([eb1c5f1](https://github.com/usepresencia/api-presencia/commit/eb1c5f17c751d2eaa57890d6b24c01c039fef254))
- **agenda:** adiciona helper agendaNow para relogio de brasilia ([cd1696a](https://github.com/usepresencia/api-presencia/commit/cd1696a282cdb3e5c128e244d586c954629f0506))
- **google:** atualiza e apaga o evento ao remarcar ou cancelar ([49a09e0](https://github.com/usepresencia/api-presencia/commit/49a09e010f2cef60d74e3160ef6a6098387ce948))

### Bug Fixes

- **agenda:** busca de horarios considera segundos ao descartar o minuto atual ([d74fcf6](https://github.com/usepresencia/api-presencia/commit/d74fcf6951649c86dda97f7339965bf229d00734))
- **agenda:** busca de horarios descarta inicios ja passados no dia de hoje ([d3290f2](https://github.com/usepresencia/api-presencia/commit/d3290f2d256e82e7d36ce333abe5715f5bb8a544))
- **agenda:** card do whatsapp conta agendamentos e conversas do dia em Brasilia ([1685dce](https://github.com/usepresencia/api-presencia/commit/1685dcee910f428480d22fc06413b4f4e6fbffa9))
- **agenda:** compara horarios com o relogio de brasilia ([de630f0](https://github.com/usepresencia/api-presencia/commit/de630f0f9b419a7f704c0fe8ddc2395a93bb32b4))
- **agenda:** disponibilidade calcula limites de dia sem depender do fuso do processo ([270cb2a](https://github.com/usepresencia/api-presencia/commit/270cb2a0d3a6f813443be9a4e9e610a08dc1b2a7))
- **agenda:** fake timers dos testes novos so travam o Date ([56e764b](https://github.com/usepresencia/api-presencia/commit/56e764b91af8219079ac55a199ccb33cbb7f5d05))
- **agenda:** painel do profissional calcula hoje e periodos no relogio de brasilia ([fd43b00](https://github.com/usepresencia/api-presencia/commit/fd43b0087308ca9e50177579a2b8136c3be54e5b))
- **agenda:** restaura TZ do teste sem virar a string undefined ([2020058](https://github.com/usepresencia/api-presencia/commit/202005828e6dd4e836b4347b061f171778b1e139))
- **google:** eventos exportados no horario de brasilia com marca do agendamento ([ef7729b](https://github.com/usepresencia/api-presencia/commit/ef7729bfeb764eea0d9a6e9f58ddcdd8ae665cec))
- **google:** importa bloqueios no relogio da agenda e remove os que sumiram ([ccbe46c](https://github.com/usepresencia/api-presencia/commit/ccbe46c5046957d06a1f0387fc164b7ceb23cbdb))
- **google:** nao recria evento de agendamento cancelado e apaga todos os eventos dele ([bf6ab71](https://github.com/usepresencia/api-presencia/commit/bf6ab717fd3ec2074ca17c30efc4d22641a55f1e))
- **google:** webhook serializa por conexao, pagina com 2500 e janela exclusiva no fim ([7ff6c61](https://github.com/usepresencia/api-presencia/commit/7ff6c61973f39c8ae19fbe452caaf02e4b3c5d73))
- **presencia:** congela o relogio do teste do prompt com offset explicito ([c68a727](https://github.com/usepresencia/api-presencia/commit/c68a727dc100962cc9395101c0631dcf55a65b0c))
- **presencia:** criacao de agendamento nunca reativa lembrete cancelado ([afc15b5](https://github.com/usepresencia/api-presencia/commit/afc15b57f114056525a923348cb3f301f71e8449))
- **presencia:** data e hora do prompt usa o fuso de brasilia ([b752cbd](https://github.com/usepresencia/api-presencia/commit/b752cbd01948d419ec740e38080ccdb336b8bf30))
- **presencia:** executor de lembretes pega a tarefa de forma atomica e nao sobrescreve remarcacao ([fa553d3](https://github.com/usepresencia/api-presencia/commit/fa553d3b404d80cea7c3119e9f9a74920f9741fa))
- **presencia:** executor devolve a tarefa a pendente quando a checagem de pulo falha ([5611605](https://github.com/usepresencia/api-presencia/commit/56116058990bed143d839702bf88e771f2b9b958))
- **presencia:** feedback pos-visita nao agenda tarefa ja expirada em finalizacao tardia ([be66306](https://github.com/usepresencia/api-presencia/commit/be66306742742d54f7a3237deb4b1ac24df7b835))
- **presencia:** lembretes agendados a partir do instante real do agendamento ([df13df2](https://github.com/usepresencia/api-presencia/commit/df13df2e4176f64dde86adc06a596b47f1dacec1))
- **presencia:** limpa o fluxo pendente quando agendar, remarcar ou cancelar ([9b27136](https://github.com/usepresencia/api-presencia/commit/9b27136b51780327c6a81311410b03b7b3709b15))
- **presencia:** prazos de remarcacao e cancelamento usam o relogio da agenda ([2a1e52c](https://github.com/usepresencia/api-presencia/commit/2a1e52cdf30ea340c245631609cd8821bcb2a726))
- **presencia:** reagendamento reativa lembretes terminais e atualiza os ainda pendentes ([9913458](https://github.com/usepresencia/api-presencia/commit/9913458fa030c12348d04f9b9e1b31f8237cc2b0))
- **presencia:** reativa lembretes cancelados ao reagendar em vez de perde-los ([0c3fcbf](https://github.com/usepresencia/api-presencia/commit/0c3fcbfaacaae227ba363b3d82059c6ff633db8b))
- **presencia:** remove travessao de testes adicionados nesta branch ([dc6e23e](https://github.com/usepresencia/api-presencia/commit/dc6e23ed73940ac943f7d1dce1d9151ca2e8aebb))
- **presencia:** so limpa pendingFlow se ainda for o fluxo esperado ([13a8600](https://github.com/usepresencia/api-presencia/commit/13a8600b6954b0f66f270dbcb722e0b8d9ddc088))
- **presencia:** texto do lembrete formata data e hora em UTC ([6412679](https://github.com/usepresencia/api-presencia/commit/6412679217ebba8dd0755313d9589dd04102e2d3))
- **presencia:** trigger executor pula lembretes de agendamento cancelado ([1aa3a06](https://github.com/usepresencia/api-presencia/commit/1aa3a069d83baa9fe25b75cff53ec02bb082ee93))
- **schedule:** crons de horario fixo rodam no fuso de Brasilia ([326b615](https://github.com/usepresencia/api-presencia/commit/326b615612d41960d3f6877f8661fef9df359486))

### [0.0.60](https://github.com/usepresencia/api-presencia/compare/v0.0.59...v0.0.60) (2026-09-28)

### Features

- **agenda:** itens do agendamento e servicos que nao ocupam agenda ([d6a3b89](https://github.com/usepresencia/api-presencia/commit/d6a3b89fd038adbb71b3b36d028020181c000d0d))
- **presencia:** busca de horarios usa a duracao da ordem de servico ([36a6daf](https://github.com/usepresencia/api-presencia/commit/36a6daf33cba3e12d77cefbf662f689ff17e5959))
- **presencia:** ordem de servico e catalogo no prompt ([97c0e46](https://github.com/usepresencia/api-presencia/commit/97c0e46e9bdd538338b948114530ee32c161af6c))
- **presencia:** ordem de servico persistida na sessao da conversa ([df064b4](https://github.com/usepresencia/api-presencia/commit/df064b405a6782b79b651797539d836db33afdd2))
- **presencia:** regras da ordem de servico na sessao ([9b24430](https://github.com/usepresencia/api-presencia/commit/9b2443056fcb7e886fcf8f54fe9b3a2c303097c1))
- **presencia:** submit_order lanca a ordem como agendamento com itens ([f69de92](https://github.com/usepresencia/api-presencia/commit/f69de92f4b704fe5ec5aa1fcee62932add443ea8))
- **presencia:** submit_order vira o unico caminho de agendamento da ia ([fe7f1f4](https://github.com/usepresencia/api-presencia/commit/fe7f1f4b9f0c4ef83307b399c655c6c7c94c30de))
- **presencia:** tools para montar a ordem de servico ([2fc5167](https://github.com/usepresencia/api-presencia/commit/2fc516744b3299e779f0b18a9b5e1f611e42dabf))

### Bug Fixes

- **presencia:** busca de horarios com ordem aberta usa sempre a duracao da ordem ([cee60ab](https://github.com/usepresencia/api-presencia/commit/cee60abb3659d9e8dfea5dc02962407d665e0f7b))
- **presencia:** ordem atual mostra o horario legivel no prompt ([dbc3c25](https://github.com/usepresencia/api-presencia/commit/dbc3c255e86c334531bc098eadca8735cbe6dc27))
- **presencia:** resumo do agendamento usa o horario gravado sem converter fuso ([24bad5e](https://github.com/usepresencia/api-presencia/commit/24bad5e0e5a669dec4c7d14f48ecca4cade5d538))
- **presencia:** set_order_details valida profissional e horario sem fuso explicito ([cd854cc](https://github.com/usepresencia/api-presencia/commit/cd854cc5752bcb2c586443231f92ceb2f13049c7))
- **presencia:** submit_order avisa mudancas no catalogo e grava a ordem atualizada ([0f8796b](https://github.com/usepresencia/api-presencia/commit/0f8796bf4ad7bcc3ba46d79e4c5782db5da882d1))
- **presencia:** submit_order devolve sucesso mesmo se limpar a ordem falhar apos gravar ([770608f](https://github.com/usepresencia/api-presencia/commit/770608fe8021865679b7d7a778fc6a765f2b1cec))

### [0.0.59](https://github.com/usepresencia/api-presencia/compare/v0.0.58...v0.0.59) (2026-09-28)

### Bug Fixes

- **fallback:** conflito de horario sugere um horario so ([9290192](https://github.com/usepresencia/api-presencia/commit/9290192c4cee52639245e28b284b793d1ce03fb2))
- **prompt:** estrategia de agendamento vale em confirmacao com fluxo de agenda ativo ([9e01f06](https://github.com/usepresencia/api-presencia/commit/9e01f06a5594722c1a8966e0d1043d2639be3aae))
- **prompt:** exemplo de recuperacao de etapa sugere um horario, nao mostra horarios ([23dc1d6](https://github.com/usepresencia/api-presencia/commit/23dc1d6f39fcc2d0149dd2c711891446a6d7d9f6))
- **prompt:** ia oferece um horario por vez ([7562d50](https://github.com/usepresencia/api-presencia/commit/7562d501324a4299edbd3c7685b93a091185de51))
- **prompt:** remove placeholder numerado de horario no exemplo de colchetes ([4be2652](https://github.com/usepresencia/api-presencia/commit/4be2652a6de4b325eb42490b3de7c5f9962b13b3))

### [0.0.58](https://github.com/usepresencia/api-presencia/compare/v0.0.57...v0.0.58) (2026-09-25)

### Features

- **presencia:** nova tentativa exige a ferramenta da acao afirmada ([8aec7c8](https://github.com/usepresencia/api-presencia/commit/8aec7c8ebdeddd31515fcf4f36d8e09b4558aff6))
- **prompt:** injeta o catalogo de servicos com ids reais em todo turno ([cbf896f](https://github.com/usepresencia/api-presencia/commit/cbf896f34d722b7cf332fc352d625ae08e1ff6a9))

### Bug Fixes

- **ferramentas:** create_appointment devolve resumo do horario agendado ([299b521](https://github.com/usepresencia/api-presencia/commit/299b521bd9861109171bede02925bd3721cc639c))
- **ferramentas:** valida professionalProfileId e resolve o unico profissional do tenant ([b1e3197](https://github.com/usepresencia/api-presencia/commit/b1e3197f740e19469400cc03d2c70d41b8e222f7))
- **intencao:** ajuste de dia ou periodo num agendamento novo nao vira remarcacao ([3b1e4a7](https://github.com/usepresencia/api-presencia/commit/3b1e4a78a400ccf6134776d8d4eb863e591b6fbb))

### [0.0.57](https://github.com/usepresencia/api-presencia/compare/v0.0.56...v0.0.57) (2026-09-24)

### Features

- **grounding:** aceita contexto de negocio e restricoes operacionais como respaldo ([64d4d99](https://github.com/usepresencia/api-presencia/commit/64d4d99a6eaafb90aa4966e8771cc7b0b411005f))
- **ia:** permite forcar chamada de ferramenta via toolChoice ([40a7fd7](https://github.com/usepresencia/api-presencia/commit/40a7fd7675a4b80fe6d8ba1727616708ee3ba2bd))
- **observabilidade:** adiciona metrica de nova tentativa por grounding ([452f9a6](https://github.com/usepresencia/api-presencia/commit/452f9a60fc25e7b088641045d89ea82ff2d5e961))
- **presencia:** forca consulta a ferramenta na primeira chamada de intencoes de dados ([8d6b596](https://github.com/usepresencia/api-presencia/commit/8d6b5960db1729e70b399f0b5766d8489750ee3d))
- **presencia:** tenta de novo com ferramenta obrigatoria antes de escalar por grounding ([cb2043d](https://github.com/usepresencia/api-presencia/commit/cb2043d8570bcc409f42f914b26c25f7bf3db7d0))

### Bug Fixes

- **grounding:** texto do tenant so ancora preco e prazo e escrita tentada bloqueia nova tentativa ([5734005](https://github.com/usepresencia/api-presencia/commit/5734005ca9d1a80a643913f555a4dbbd679dc4d8))
- **prompt:** troca horarios fixos dos exemplos por marcadores ([616a6c5](https://github.com/usepresencia/api-presencia/commit/616a6c54f52345705d68e64daab14aad83c56d49))

### [0.0.56](https://github.com/usepresencia/api-presencia/compare/v0.0.55...v0.0.56) (2026-09-20)

### Bug Fixes

- formata preço em BRL nos tool results consumidos pela IA ([40b12b0](https://github.com/usepresencia/api-presencia/commit/40b12b004005db5b2da47504ab62e5d6c8ddabfd))

### [0.0.55](https://github.com/usepresencia/api-presencia/compare/v0.0.54...v0.0.55) (2026-09-20)

### Features

- registra atividade de agendamento da IA para o card Minha recepção ([486183c](https://github.com/usepresencia/api-presencia/commit/486183c9d0499eabfc7cbb81b723d7b931d57b76))

### [0.0.54](https://github.com/usepresencia/api-presencia/compare/v0.0.53...v0.0.54) (2026-09-20)

### Bug Fixes

- mescla context.contactId antes da validação Zod das tools ([ef8d92b](https://github.com/usepresencia/api-presencia/commit/ef8d92bce6b70e909b8bfe68d4994c7c80d73f40))

### [0.0.53](https://github.com/usepresencia/api-presencia/compare/v0.0.52...v0.0.53) (2026-09-20)

### Bug Fixes

- agendamento só é confirmado se a tool rodou; remove parênteses e 2ª bolha redundante do prompt ([6478f94](https://github.com/usepresencia/api-presencia/commit/6478f949d2f49cbdd0633dbb4e10890aa1142f17))

### [0.0.52](https://github.com/usepresencia/api-presencia/compare/v0.0.51...v0.0.52) (2026-09-20)

### Bug Fixes

- remove pergunta de período (manhã/tarde/noite) e faz IA sugerir horários concretos ([0b6b2ea](https://github.com/usepresencia/api-presencia/commit/0b6b2ea258011f9b211ae07feca540ea7fb2480a))

### [0.0.51](https://github.com/usepresencia/api-presencia/compare/v0.0.50...v0.0.51) (2026-09-20)

### Bug Fixes

- corrige lint (unknown em template literal) no log de erro do status update ([9f911cb](https://github.com/usepresencia/api-presencia/commit/9f911cb1bd559970022a37321755feacbf4f0d1b))
- para de descartar em silêncio erros HTTP de status update (typing/read) da Meta ([ddf8297](https://github.com/usepresencia/api-presencia/commit/ddf8297b6311b722c244c838b936de5755494b74))

### [0.0.50](https://github.com/usepresencia/api-presencia/compare/v0.0.49...v0.0.50) (2026-09-20)

### Bug Fixes

- grounding aceita respaldo de resposta anterior da IA; adiciona util de formatação de moeda ([00f8fab](https://github.com/usepresencia/api-presencia/commit/00f8faba31fce468cf80c2d2faac3b6e10c81f10))

### [0.0.49](https://github.com/usepresencia/api-presencia/compare/v0.0.48...v0.0.49) (2026-09-19)

### Bug Fixes

- contactId da conversa tem prioridade sobre o da IA, e erro não-transiente não repete retry ([5953f33](https://github.com/usepresencia/api-presencia/commit/5953f3317c88511e25e1289af6662c61c572e2f8))

### [0.0.48](https://github.com/usepresencia/api-presencia/compare/v0.0.47...v0.0.48) (2026-09-19)

### Bug Fixes

- evita alucinação de prazo de entrega/duração de serviço ([248ebac](https://github.com/usepresencia/api-presencia/commit/248ebacb80a88520871a7e780daa69b290919022))

### [0.0.47](https://github.com/usepresencia/api-presencia/compare/v0.0.46...v0.0.47) (2026-09-19)

### [0.0.46](https://github.com/usepresencia/api-presencia/compare/v0.0.45...v0.0.46) (2026-09-19)

### [0.0.45](https://github.com/usepresencia/api-presencia/compare/v0.0.44...v0.0.45) (2026-09-19)

### Bug Fixes

- evita descarte de mensagem por expiração prematura do debounce ([212a148](https://github.com/usepresencia/api-presencia/commit/212a148355d74feda9cdf0dac56d3aa679d28951))

### [0.0.44](https://github.com/usepresencia/api-presencia/compare/v0.0.43...v0.0.44) (2026-09-19)

### Bug Fixes

- corrige falso positivo de alucinação para preços redondos em reais ([5309a82](https://github.com/usepresencia/api-presencia/commit/5309a82734bfa6754007333e8f6c23ab66a3b6c0))

### [0.0.43](https://github.com/usepresencia/api-presencia/compare/v0.0.42...v0.0.43) (2026-09-18)

### Bug Fixes

- evita colisão de tenant ao reconectar número WhatsApp reciclado ([1b2fda9](https://github.com/usepresencia/api-presencia/commit/1b2fda9be0058eb297165eac97833244a39c5da0))

### [0.0.42](https://github.com/usepresencia/api-presencia/compare/v0.0.41...v0.0.42) (2026-09-17)

### Bug Fixes

- permite tenant gerenciar os próprios templates de WhatsApp ([eae7377](https://github.com/usepresencia/api-presencia/commit/eae7377eac3d9accbce6dcb3faaeacfb310091bb))

### [0.0.41](https://github.com/usepresencia/api-presencia/compare/v0.0.40...v0.0.41) (2026-09-17)

### Bug Fixes

- reconhece workspace em trial como assinatura ativa ([a654dec](https://github.com/usepresencia/api-presencia/commit/a654dec4065107508d0fdcd31b4e7c95f19c1f22))

### [0.0.40](https://github.com/usepresencia/api-presencia/compare/v0.0.39...v0.0.40) (2026-09-01)

### Bug Fixes

- elimina respostas duplicadas e concorrentes da IA no WhatsApp ([e82f6d9](https://github.com/usepresencia/api-presencia/commit/e82f6d930884ab4fbb3dad5dc05bf6eec04ac2a7))

### [0.0.39](https://github.com/usepresencia/api-presencia/compare/v0.0.38...v0.0.39) (2026-08-31)

### Bug Fixes

- impede toggles de auto-reply/presencia de reordenar a lista de conversas ([9f0f131](https://github.com/usepresencia/api-presencia/commit/9f0f1313ba410315b0cfc281a0d8cca7a5996c5a))

### [0.0.38](https://github.com/usepresencia/api-presencia/compare/v0.0.37...v0.0.38) (2026-08-31)

### Bug Fixes

- dá retry com backoff no healthcheck do deploy ([66e19e3](https://github.com/usepresencia/api-presencia/commit/66e19e3a584e24cfe0f4c558d59cabdd45e72542))

### [0.0.37](https://github.com/usepresencia/api-presencia/compare/v0.0.36...v0.0.37) (2026-08-31)

### Bug Fixes

- desempata ordenação da lista de conversas por id ([4469da5](https://github.com/usepresencia/api-presencia/commit/4469da5e8d5a40ca3c0954e345425c47e3ba1a01))

### [0.0.36](https://github.com/usepresencia/api-presencia/compare/v0.0.35...v0.0.36) (2026-08-31)

### [0.0.35](https://github.com/usepresencia/api-presencia/compare/v0.0.34...v0.0.35) (2026-08-31)

### Bug Fixes

- liga presença online só durante a resposta (Evolution) ([ff5fba4](https://github.com/usepresencia/api-presencia/commit/ff5fba4bb9487ddf10ae70e9ca8073e7c37da848))
- marca nova conexão Evolution como sempre online (alwaysOnline) ([bc31344](https://github.com/usepresencia/api-presencia/commit/bc31344812c0b2cda8edfe2ed2cefd5518bb1ad2))

### [0.0.34](https://github.com/usepresencia/api-presencia/compare/v0.0.33...v0.0.34) (2026-08-31)

### Bug Fixes

- separa markAsRead de sendTypingIndicator no IWhatsAppTransport ([9e943a5](https://github.com/usepresencia/api-presencia/commit/9e943a5113b1b34476a851a61b3072b81138ab78))

### [0.0.33](https://github.com/usepresencia/api-presencia/compare/v0.0.32...v0.0.33) (2026-08-31)

### Features

- adiciona soft-delete de conversa (DELETE /conversation/:id) ([a9182af](https://github.com/usepresencia/api-presencia/commit/a9182af97f87308220051da2d297adff4be5e189))

### [0.0.32](https://github.com/usepresencia/api-presencia/compare/v0.0.31...v0.0.32) (2026-08-30)

### Bug Fixes

- normaliza clientIdentifier da Evolution em E.164 pra deduplicar contato/conversa ([bec5960](https://github.com/usepresencia/api-presencia/commit/bec5960ffb6887a6aeed7e393f808d10cfc8ced1))

### [0.0.31](https://github.com/usepresencia/api-presencia/compare/v0.0.30...v0.0.31) (2026-08-30)

### Features

- adiciona EvolutionWhatsAppTransport ([a959952](https://github.com/usepresencia/api-presencia/commit/a959952d33986cad977274496bbd580889c1aa82))
- adiciona resolução de EvolutionWhatsAppTransport no WhatsAppTransportFactory ([ab83c8c](https://github.com/usepresencia/api-presencia/commit/ab83c8ccfeac6d4b87d877f1f6743b91c0b80c29))
- adiciona sendText e sendPresence ao EvolutionWhatsAppClient ([64aa5ef](https://github.com/usepresencia/api-presencia/commit/64aa5ef7f5daf45e57317b41848c9b40519bf408))
- roteia envio pela conexão que recebeu a mensagem (Conversation.connectionId) ([a25d8ae](https://github.com/usepresencia/api-presencia/commit/a25d8ae6f8fb3c6050423f95a4f2c397bae92eab))
- webhook da Evolution processa mensagens (MESSAGES_UPSERT) pelo pipeline de chat ([fda4cc2](https://github.com/usepresencia/api-presencia/commit/fda4cc2899ee907b39a550bceb8cded9c39f3d65))

### [0.0.30](https://github.com/usepresencia/api-presencia/compare/v0.0.29...v0.0.30) (2026-08-30)

### Features

- adiciona IWhatsAppTransport e connectionId em NormalizedIncomingMessage ([50633a5](https://github.com/usepresencia/api-presencia/commit/50633a546262c4199f0ff2437f29329c0c54abe0))
- adiciona WhatsAppTransportFactory (só meta_cloud por enquanto) ([0dc7651](https://github.com/usepresencia/api-presencia/commit/0dc7651cd08f32ff8565426d2c038dee05570e04))
- extrai MetaWhatsAppTransport de WhatsAppChannelProvider ([68d5640](https://github.com/usepresencia/api-presencia/commit/68d56400dfa9648fc376769858cedf12797413cc))
- extrai WhatsAppInboundMessageService do WhatsappWebhookController ([3543470](https://github.com/usepresencia/api-presencia/commit/3543470c90eb4270b47e65101659f01e2876b0ee))

### Bug Fixes

- corrige parâmetro não usado no stub inicial do WhatsAppTransportFactory ([c1a1762](https://github.com/usepresencia/api-presencia/commit/c1a17626187236f34f2a94aa1e2582f14401ad76))

### [0.0.29](https://github.com/usepresencia/api-presencia/compare/v0.0.28...v0.0.29) (2026-08-30)

### Bug Fixes

- exclui webhook/whatsapp/evolution do prefixo global api/v1 ([33914cc](https://github.com/usepresencia/api-presencia/commit/33914cc5ecc3a49533903f1481de722189de06a3))

### [0.0.28](https://github.com/usepresencia/api-presencia/compare/v0.0.27...v0.0.28) (2026-08-30)

### Features

- adiciona endpoints de start/regenerate QR Code evolution e branch de disconnect ([ceb55c9](https://github.com/usepresencia/api-presencia/commit/ceb55c938593a1e839275aa937edf5b97d3674b3))
- adiciona evolutionInstanceName e findByEvolutionInstanceName ao repositório de conexões ([5b5674e](https://github.com/usepresencia/api-presencia/commit/5b5674e83fab37cd3464af4c34d3695258399f99))
- adiciona EvolutionWhatsAppClient ([c63ecf9](https://github.com/usepresencia/api-presencia/commit/c63ecf993dbd8a4afebc651729c639a7785cb3f0))
- adiciona provider evolution e evolutionInstanceName ao WhatsAppConnection ([3cabd3b](https://github.com/usepresencia/api-presencia/commit/3cabd3b8c021f5e8649c136b86c841d26d9caa74))
- adiciona webhook de connection.update da Evolution API ([e4ab7a0](https://github.com/usepresencia/api-presencia/commit/e4ab7a0d1c20c4212c0bb6c940d1fc3e9d2ebd8d))
- adiciona WhatsAppEvolutionActivationService ([cb79e19](https://github.com/usepresencia/api-presencia/commit/cb79e19e2d09fa07cc934a29e4168ce2299c8d23))
- registra EvolutionWhatsAppClient e webhook no módulo ([eab406a](https://github.com/usepresencia/api-presencia/commit/eab406ae7983901ec2ae5207882d20d9989e6ffc))

### Bug Fixes

- corrige achados de code review no fluxo de conexão evolution ([7e62dfa](https://github.com/usepresencia/api-presencia/commit/7e62dfa590caae62e783b3358f32bd941c0dbe3f))

### [0.0.27](https://github.com/usepresencia/api-presencia/compare/v0.0.26...v0.0.27) (2026-08-29)

### Features

- adiciona colunas de header/footer/botoes ao WhatsAppTemplate sandbox ([5cbb078](https://github.com/usepresencia/api-presencia/commit/5cbb078e76981c4924cddebf2526e2027291dba0))
- adiciona model WhatsAppHealthSnapshot para histórico de tendências ([24543cd](https://github.com/usepresencia/api-presencia/commit/24543cd88d4f62afab7decd5f0632bb101d8102a))
- adiciona service de stats de dashboard do WhatsApp com cache de 60s ([ea583f6](https://github.com/usepresencia/api-presencia/commit/ea583f688c2cdc1fb504213965fe6eaea7af95ab))
- adiciona tipos de header/footer/botoes e achatamento de components de template ([dfc4f19](https://github.com/usepresencia/api-presencia/commit/dfc4f1943302359b38896d7fb3b28e892cf9f45c))
- adiciona upload de midia e monta header/footer/botoes na criacao de templates ([1d4fc94](https://github.com/usepresencia/api-presencia/commit/1d4fc94685347b369d8a5cc270afeaf73f772a7b))
- calcula tempo médio de resposta da Presencia no MetricsService ([055d1f9](https://github.com/usepresencia/api-presencia/commit/055d1f9bf00030a3266686057282e88d0ab51d88))
- cliente Meta ganha leitura e escrita de templates reais ([1148540](https://github.com/usepresencia/api-presencia/commit/11485408444cf521eb47ac53d741e7e08b2bf723))
- consultar quality rating, verificação de negócio e limite de mensagens da Meta ([b360a38](https://github.com/usepresencia/api-presencia/commit/b360a38e566059288853b2778b1142b92086ba96))
- cron diário de snapshot de saúde do WhatsApp ([6c7cc41](https://github.com/usepresencia/api-presencia/commit/6c7cc4121dc091451b98c397bbbde386ecd7c750))
- endpoint de upload de midia e criacao completa de templates com header/footer/botoes ([ec3f01f](https://github.com/usepresencia/api-presencia/commit/ec3f01fc188613008a477660f6bdcd4eb939ef1d))
- expoe updatedAt real do template sandbox na listagem e criacao ([f98cc75](https://github.com/usepresencia/api-presencia/commit/f98cc756c3ac0d6c89c0dde692af39d6f737672f))
- expor connectedAt, planCode e botActive na listagem de conexões WhatsApp ([6534965](https://github.com/usepresencia/api-presencia/commit/653496577fa086c627f1d1d35388e6974e096aa8))
- expor tendência de quality rating e uso de mensagens na listagem ([bcb635d](https://github.com/usepresencia/api-presencia/commit/bcb635d1414ea160cc79783c3aad146d8de0e308))
- findAllConnected no repositório de conexões WhatsApp ([a75e002](https://github.com/usepresencia/api-presencia/commit/a75e002a21a6cc0ee542004220972fd6389cc49b))
- funções puras de tendência de quality rating e uso de mensagens ([9b07e4b](https://github.com/usepresencia/api-presencia/commit/9b07e4b027d7a751f18cfa6ea712834b394bd39d))
- rastreia quando o status real do template mudou pra alimentar atualizado ha X ([9413e0c](https://github.com/usepresencia/api-presencia/commit/9413e0ca01847b2a970dc4661cbfdb37227e5dc0))
- seed grava snapshot de ontem para exercitar tendência do WhatsApp ([cee2757](https://github.com/usepresencia/api-presencia/commit/cee275702bf24d619cbdbfc91ddf3b9de8327937))
- templates fora do sandbox usam a Meta real em vez de 403 ([e4dee8f](https://github.com/usepresencia/api-presencia/commit/e4dee8fb07b76bf5118cc0961bc49da227a1028c))

### Bug Fixes

- seed do dev cria conexão WhatsApp mock e remove modelos obsoletos ([f2a72fe](https://github.com/usepresencia/api-presencia/commit/f2a72fe032082c01de4892d2e66f3528bc947dec))
- unifica resposta dos endpoints de conexão e adiciona GET dashboard-stats ([c5c2c47](https://github.com/usepresencia/api-presencia/commit/c5c2c47062fea51de3cd6a0a3b853c93be39dab6))

### [0.0.26](https://github.com/usepresencia/api-presencia/compare/v0.0.25...v0.0.26) (2026-08-29)

### Features

- add Firebase Auth Emulator to local docker-compose dev setup ([1e4e795](https://github.com/usepresencia/api-presencia/commit/1e4e795872ddf1474ebffb28e0c376d2198614fc))

### [0.0.25](https://github.com/usepresencia/api-presencia/compare/v0.0.24...v0.0.25) (2026-08-26)

### Bug Fixes

- stay silent when ouvidoria-municipal reports a deliberately ignored duplicate ([eb706bf](https://github.com/usepresencia/api-presencia/commit/eb706bf27e4cf46e90097f9072ccc9880627f4e7))

### [0.0.24](https://github.com/usepresencia/api-presencia/compare/v0.0.23...v0.0.24) (2026-08-25)

### Features

- route ouvidoria tenants to the complaint-intake pipeline ([25f00a1](https://github.com/usepresencia/api-presencia/commit/25f00a1048d0a84a492ae26e292cf531c77c3a1d))
- transcribe and describe images/audio for ouvidoria via WhatsApp ([68022bc](https://github.com/usepresencia/api-presencia/commit/68022bc451a950b8220c29d2b7ba7b9f436032be))

### Bug Fixes

- harden the ouvidoria WhatsApp bridge per e2e review findings ([540aebb](https://github.com/usepresencia/api-presencia/commit/540aebba023833a7ad188d543af015bba73c695a))

### [0.0.23](https://github.com/usepresencia/api-presencia/compare/v0.0.22...v0.0.23) (2026-08-25)

### Bug Fixes

- resolveMembershipRole falha seguro para RECEPTION em valor invalido ([fe0fa9c](https://github.com/usepresencia/api-presencia/commit/fe0fa9c94ad5f867bb68532a09e26ce521024b72))

### [0.0.22](https://github.com/usepresencia/api-presencia/compare/v0.0.21...v0.0.22) (2026-08-25)

### Features

- add ouvidoria plan code ([33d057d](https://github.com/usepresencia/api-presencia/commit/33d057d69ce3b44e122828940888eaaf56110230))
- **auth:** add ouvidoriaAccess to SessionUser ([d23f42b](https://github.com/usepresencia/api-presencia/commit/d23f42bff740c8e883510e4d3694804f125ffc73))
- **auth:** forward ouvidoriaAccess in the session response ([080af2f](https://github.com/usepresencia/api-presencia/commit/080af2f4a9362e5e916ef2326a777be7dcc10211))
- **auth:** read ouvidoriaAccess claim in both session-resolution paths ([92c2ac5](https://github.com/usepresencia/api-presencia/commit/92c2ac5fd6d03edfed0031900b7bb90dc976bc03))
- include the tenant plan in createSession's response ([8bf22c1](https://github.com/usepresencia/api-presencia/commit/8bf22c171656a651bdd108c7aa1cdb7396f41bef))
- let setupFirstLogin join an existing tenant as a non-owner member ([c16b2f3](https://github.com/usepresencia/api-presencia/commit/c16b2f3763ef4bb5c9f5e6c292dd011d875ee685))
- recognize the ouvidoria plan in PLAN_TO_LEVEL and FirestoreWorkspace ([e66cb22](https://github.com/usepresencia/api-presencia/commit/e66cb22c747729b94beba2a638d77e23950e859d))

### Bug Fixes

- align GET /auth/tenants tenant shape with session's plan field ([3a3a42d](https://github.com/usepresencia/api-presencia/commit/3a3a42d28988e85e091802fdccd29243f0d0a532))
- derive tenant ownerUserId from firestore workspace owner ([606f51d](https://github.com/usepresencia/api-presencia/commit/606f51d69a9b0146acfd93c6b12347a184a5fedb))
- remove the ouvidoriaAccess claim, superseded by the ouvidoria plan ([4fb05b3](https://github.com/usepresencia/api-presencia/commit/4fb05b3d2c8be7f2d2458d09beadd2d9f9b0a51e))
- validate Firestore membershipRole before use in setupFirstLogin ([fbe8074](https://github.com/usepresencia/api-presencia/commit/fbe80746ba3a2a6cf68c210a3ca42116b878c41c))

### [0.0.21](https://github.com/usepresencia/api-presencia/compare/v0.0.20...v0.0.21) (2026-08-20)

### Bug Fixes

- **presencia:** triggers forçados de escalação persistem EscalationLog real ([61fec63](https://github.com/usepresencia/api-presencia/commit/61fec63d6b82cf54cba64ce80cee7a1c409a1338))

### [0.0.20](https://github.com/usepresencia/api-presencia/compare/v0.0.19...v0.0.20) (2026-08-20)

### Bug Fixes

- **presencia:** torna resolveEscalation atômico ([39a2a90](https://github.com/usepresencia/api-presencia/commit/39a2a907e3670cec5fd71465e1f73b1573cc0971))

### [0.0.19](https://github.com/usepresencia/api-presencia/compare/v0.0.18...v0.0.19) (2026-08-20)

### Bug Fixes

- **auth:** adiciona COPYWRITE ao enum PlatformRole ([44fc6dd](https://github.com/usepresencia/api-presencia/commit/44fc6ddf1b070be040844b18ec40d9849439880d))

### [0.0.18](https://github.com/usepresencia/api-presencia/compare/v0.0.17...v0.0.18) (2026-08-13)

### Features

- **presencia:** detecta quando o supervisor já respondeu durante escalação ([2523a3a](https://github.com/usepresencia/api-presencia/commit/2523a3af3ada32019c4f191b375e14db1151930d))
- **presencia:** expõe activeEscalationId e escalationReplied ([c592ac6](https://github.com/usepresencia/api-presencia/commit/c592ac6b8e66a0fc53041d03d262f2475a5f999d))
- **presencia:** persiste e expõe a nota de resolução de escalação ([ba931a3](https://github.com/usepresencia/api-presencia/commit/ba931a3e910d7158ee9d07eb7e47d98fa857f052))

### Bug Fixes

- **presencia:** corrige 4 achados da revisão final da branch de escalação ([870e8d2](https://github.com/usepresencia/api-presencia/commit/870e8d27e638506c14003775c5a4b9f3e399157e))
- **presencia:** move escrita de escalationReplied pra depois da persistência ([7921c2e](https://github.com/usepresencia/api-presencia/commit/7921c2e25930923e031a39ba0bfc9813e1f0eb3d))
- **presencia:** resolver escalação sempre reativa a Presencia ([8f605bf](https://github.com/usepresencia/api-presencia/commit/8f605bfd824d1c348e634605b1ee852d0d0ba8c5))

### [0.0.17](https://github.com/usepresencia/api-presencia/compare/v0.0.16...v0.0.17) (2026-08-12)

### Features

- **presencia:** adiciona EscalationLog.notificationWamid ([4ca2b16](https://github.com/usepresencia/api-presencia/commit/4ca2b162932a7dec7e20d9a264db3ab1142c961f))
- **presencia:** busca de mensagem por wamid no repositório ([5abd41d](https://github.com/usepresencia/api-presencia/commit/5abd41d0987183b23a2d9fd32698a851868148bd))
- **presencia:** citacao manual pelo profissional (backend) ([24eb69f](https://github.com/usepresencia/api-presencia/commit/24eb69faefb17dcf22f9e2312c41b0240cbc498a))
- **presencia:** computa janela de rajada e resolve citação do cliente ([34a1f2d](https://github.com/usepresencia/api-presencia/commit/34a1f2d7a4556b93263d5cc8b3ad62beb5a5ee86))
- **presencia:** conecta bolhas citadas nos 3 pontos de envio ([8a4eb15](https://github.com/usepresencia/api-presencia/commit/8a4eb152cc572f72a1c14cb604dcaa4b6d816a40))
- **presencia:** definição e schema da tool reply_to_message ([7402353](https://github.com/usepresencia/api-presencia/commit/740235330d37d8414a371a22ba770662cfb50058))
- **presencia:** expõe preview de citação resolvido na API ([6b8f5cf](https://github.com/usepresencia/api-presencia/commit/6b8f5cfa64ee66912e056bb0b6b9a50721f55b3e))
- **presencia:** intercepta reply_to_message no loop de tool-calling ([cd71573](https://github.com/usepresencia/api-presencia/commit/cd71573218354f41ba696462697bc3f03532e747))
- **presencia:** lógica pura de cooldown e variação do lembrete de escalação ([316a8fe](https://github.com/usepresencia/api-presencia/commit/316a8fe9d4a41d8d9613c64bfb1128e8985531d7))
- **presencia:** seções de prompt pra citação (burst window + quoted context) ([b113c03](https://github.com/usepresencia/api-presencia/commit/b113c037979d500853c89e3e77a7c430a5968143))
- **presencia:** sendMessage aceita variáveis de template e retorna o wamid ([e0f31f3](https://github.com/usepresencia/api-presencia/commit/e0f31f372ceb38922a7279bafcaef1f2e82ce7b9))
- **presencia:** serviço reutilizável de checagem da janela de 24h ([1840a0b](https://github.com/usepresencia/api-presencia/commit/1840a0b80899ad903ed7858b0756b6ab5fcdd6ae))
- **presencia:** splitIntoResponseBubbles reconhece marcador REPLY ([7b589bd](https://github.com/usepresencia/api-presencia/commit/7b589bd1583cdfc9e05e81db8d7ca00c536b9dc4))
- **presencia:** suporte a context (quoted replies) no provider WhatsApp ([a5d66b1](https://github.com/usepresencia/api-presencia/commit/a5d66b1a310047528988d1e7b520d3093e39255c))

### Bug Fixes

- **ci:** corrige lint quebrado e warnings de tipo espúrios no PR ([e3a47dc](https://github.com/usepresencia/api-presencia/commit/e3a47dc8751d9bafee740cf17c27dea4d5d3f3a8))
- **presencia:** 4 achados Important + 2 Minor da revisão final do branch ([74135a5](https://github.com/usepresencia/api-presencia/commit/74135a5483f6d9c78c56244acaa5493bb81e7451))
- **presencia:** centraliza gate de auto-reply/presencia com lembrete e trava cross-tenant ([4b7a2ee](https://github.com/usepresencia/api-presencia/commit/4b7a2ee98f605b6a8cecbd599bbace3e74ee9ccd))
- **presencia:** cobre "é uma IA" e "robot/bot" no desafio de identidade ([b9b2e9f](https://github.com/usepresencia/api-presencia/commit/b9b2e9f004fc81bb3c23e57c510477fa65b5ebcb))
- **presencia:** deduplica partes consecutivas idênticas na resposta ([d02b4ce](https://github.com/usepresencia/api-presencia/commit/d02b4ce2f5b043e04e0add40512d1b036d6843f5))
- **presencia:** emite presencia_status ao reativar escalação ([e5458cc](https://github.com/usepresencia/api-presencia/commit/e5458cccd7e6994dc05882646ea1f2cd438c2f38))
- **presencia:** expõe presenciaEnabled nas rotas REST de conversa ([21adae4](https://github.com/usepresencia/api-presencia/commit/21adae4470917daa95b5cf3015edfdbf7fbd0720))
- **presencia:** expõe professionalProfileId e evita truncar lista de serviços ([b719f92](https://github.com/usepresencia/api-presencia/commit/b719f92af84c5b5cd6aec27d97189ea6ed110cd4))
- **presencia:** limpa pendingData na reativação e isola falhas por admin ([911deef](https://github.com/usepresencia/api-presencia/commit/911deefc4a5bc403157047f86c95e05a018e0858))
- **presencia:** loga conteúdo da bolha não entregue em falha de envio ([83caf5a](https://github.com/usepresencia/api-presencia/commit/83caf5a1a6b30013eb356ec364e960f39e62fe63))
- **presencia:** marcador ---NO_REPLY--- pra texto livre após respostas citadas ([f0f5c0f](https://github.com/usepresencia/api-presencia/commit/f0f5c0f0c99f49447e95e3f830ab8bfb075cff53))
- **presencia:** mock de sendMessage desatualizado + cap de bolhas truncando citação ([0788c56](https://github.com/usepresencia/api-presencia/commit/0788c56d47ee9a21e325e9e643f3cfe49ead97b7))
- **presencia:** não ignora sanitização do postLlmGuard em respostas citadas ([b58356d](https://github.com/usepresencia/api-presencia/commit/b58356d85eb5f910c7d8408ce692ec53b3e93418))
- **presencia:** nome não interrompe booking + tom leve na retomada de contexto ([ae6d715](https://github.com/usepresencia/api-presencia/commit/ae6d715edd6870087b490624640abe8d9ab866b5))
- **presencia:** notifyAdmin usa template + número global fora da janela de 24h ([03f513a](https://github.com/usepresencia/api-presencia/commit/03f513a4e411120e9c84bcbd6d1e546b8931dcd2))
- **presencia:** pergunta de identidade nunca cai no fallback técnico ([201f198](https://github.com/usepresencia/api-presencia/commit/201f198dc3d03a4d42b15b79dfc58b98b4dc86f4))
- **presencia:** permite informar preço real quando o cliente pergunta ([a70ffd2](https://github.com/usepresencia/api-presencia/commit/a70ffd234469c3256c977bf61caa8cf78d9f146f))
- **presencia:** preserva texto livre em rodada mista e corrige grounding pós-sanitização ([5edc140](https://github.com/usepresencia/api-presencia/commit/5edc14079d6af179c6302d820b454e1c99529d68))
- **presencia:** qualifica interesse antes de reapresentar o produto ([cb19a27](https://github.com/usepresencia/api-presencia/commit/cb19a27e6b0566d5b58586362da11e0e603b339e))
- **presencia:** regra de uma pergunta por vez fica branch-aware no CONTEXTO DO CLIENTE ([7b9cd6a](https://github.com/usepresencia/api-presencia/commit/7b9cd6ad77811c1d4753b8eebf49e4521d9cd2c6))
- **presencia:** remove JSON.parse desnecessário no detalhe de escalação ([c5f7de6](https://github.com/usepresencia/api-presencia/commit/c5f7de6f4525736e5e48b22d909b9dcfe8dfc85d))
- **presencia:** remove travessões do prompt e proíbe seu uso nas respostas ([5015913](https://github.com/usepresencia/api-presencia/commit/5015913f6bf7ad0436571d8cfed83c56022da9c0))
- **presencia:** skip de identity-challenge não suprime escalação legal/abusiva ([7b78e9e](https://github.com/usepresencia/api-presencia/commit/7b78e9e714884ae817ab7b0c0d3ebea606d9313b))
- **presencia:** tom de escalação segue método HEARD, sem frase fixa repetida ([7fc1094](https://github.com/usepresencia/api-presencia/commit/7fc109411cd8111e653eb2b8cedc820c267be95f))
- **presencia:** usa handleIncomingMessage nos 3 pontos de entrada + trava de criação ([3b3ff86](https://github.com/usepresencia/api-presencia/commit/3b3ff86e44204c2220d2b425f9f146acd61a14c3))

### [0.0.16](https://github.com/usepresencia/api-presencia/compare/v0.0.15...v0.0.16) (2026-08-10)

### Bug Fixes

- **whatsapp:** exclui webhook/whatsapp do prefixo /api/v1 ([8d07499](https://github.com/usepresencia/api-presencia/commit/8d074999dbe32edb99320e3f4d85d3f5af93c8a2)), closes [#101](https://github.com/usepresencia/api-presencia/issues/101)

### [0.0.15](https://github.com/usepresencia/api-presencia/compare/v0.0.14...v0.0.15) (2026-07-09)

### Features

- **platform:** adiciona FirestoreService.listWorkspaces ([57709d8](https://github.com/usepresencia/api-presencia/commit/57709d8a56682176d564a2a4d6051246a39491d8))
- **platform:** endpoint GET /platform/tenants agrega Postgres + Firestore pendente ([e7b7345](https://github.com/usepresencia/api-presencia/commit/e7b7345fa697ef2028e40bca2088619400b74ca7))
- **platform:** endpoint GET /platform/tenants/:id/members ([6c9e41a](https://github.com/usepresencia/api-presencia/commit/6c9e41aeb0941a911497c61fc32343e6efe92757))
- **platform:** endpoint PATCH /platform/tenants/:id/entitlement ([df4bd23](https://github.com/usepresencia/api-presencia/commit/df4bd235d6229af1d49af01b797cd17c04b57375))

### Bug Fixes

- **platform:** guard against missing createdAt in pending workspaces ([936977b](https://github.com/usepresencia/api-presencia/commit/936977b1cdb126cff5596601ea46428948125ae4))
- **whatsapp-activation:** trata subcode 2388001 (número já registrado em outra conta) ([5aa3bff](https://github.com/usepresencia/api-presencia/commit/5aa3bff986a92d6a02429c1c80670621bd544dc4)), closes [#73](https://github.com/usepresencia/api-presencia/issues/73) [#73](https://github.com/usepresencia/api-presencia/issues/73)

### [0.0.14](https://github.com/usepresencia/api-presencia/compare/v0.0.13...v0.0.14) (2026-07-08)

### Bug Fixes

- **presencia:** corrige erro ao salvar telefones de escalação ([7e829ea](https://github.com/usepresencia/api-presencia/commit/7e829ea0778bb7a9979dc90a58403652f53eb566))

### [0.0.13](https://github.com/usepresencia/api-presencia/compare/v0.0.12...v0.0.13) (2026-07-07)

### Features

- add EncryptionService (AES-256-GCM) and ENCRYPTION_KEY env ([#74](https://github.com/usepresencia/api-presencia/issues/74)) ([367ced9](https://github.com/usepresencia/api-presencia/commit/367ced9f1e2f59859023876e294c01339640376c))
- add POST /whatsapp/connections/:id/refresh endpoint ([#81](https://github.com/usepresencia/api-presencia/issues/81)) ([9742d90](https://github.com/usepresencia/api-presencia/commit/9742d90011afc70d3c8ae4bcae67998b4ab03d56))
- add WhatsAppActivationService orchestrating register and health ([#78](https://github.com/usepresencia/api-presencia/issues/78)) ([5134a0f](https://github.com/usepresencia/api-presencia/commit/5134a0fca0eedeb3d96449ceaed6971509f561f0))
- add WhatsAppHealthMapper with real health_status fixtures ([#76](https://github.com/usepresencia/api-presencia/issues/76)) ([8e9cc81](https://github.com/usepresencia/api-presencia/commit/8e9cc814f4237b88bc28f5c08f8a580a6c1c4781))
- refresh WhatsApp health on Meta account state webhooks ([#82](https://github.com/usepresencia/api-presencia/issues/82)) ([fc99e3b](https://github.com/usepresencia/api-presencia/commit/fc99e3b014f658ec26a1b4b961a25da7f3af46c9))
- **whatsapp-activation:** adiciona MetaWhatsAppClient, wrapper da Graph API ([#77](https://github.com/usepresencia/api-presencia/issues/77)) ([8675cc6](https://github.com/usepresencia/api-presencia/commit/8675cc643d15b63d08189423da1573b5b0d3e23b))
- **whatsapp-activation:** colunas de health, discriminador provider e métodos de repositório ([#75](https://github.com/usepresencia/api-presencia/issues/75)) ([c3045e4](https://github.com/usepresencia/api-presencia/commit/c3045e41b0628a625704dae6e2c80fb4c290239b))
- wire activation service into WhatsApp connect flows ([#80](https://github.com/usepresencia/api-presencia/issues/80)) ([d728e8f](https://github.com/usepresencia/api-presencia/commit/d728e8fc2ecc08539de50d0e48ff45d1eb1ea4c5))

### Bug Fixes

- **chat:** valida janela de 24h e aceita template no envio manual ([#88](https://github.com/usepresencia/api-presencia/issues/88)) ([c55d25b](https://github.com/usepresencia/api-presencia/commit/c55d25b069a2950d9df746a8d27a7640fd8e9447))
- corrige caminho do import de whatsapp-health.types no MetaWhatsAppClient ([#79](https://github.com/usepresencia/api-presencia/issues/79)) ([3ccc24e](https://github.com/usepresencia/api-presencia/commit/3ccc24e44ca2f23b492faedb96f634ff644acb3f))
- **whatsapp-activation:** correções da revisão final de branch ([#83](https://github.com/usepresencia/api-presencia/issues/83)) ([8356981](https://github.com/usepresencia/api-presencia/commit/83569819f9603afb6bb8946c4d330b85392309c6))

### [0.0.12](https://github.com/usepresencia/api-presencia/compare/v0.0.11...v0.0.12) (2026-07-06)

### [0.0.11](https://github.com/usepresencia/api-presencia/compare/v0.0.10...v0.0.11) (2026-07-03)

### Bug Fixes

- **auth:** create support profile for platform users in client tenants ([ed5d884](https://github.com/usepresencia/api-presencia/commit/ed5d8848365c8cbf0609bbff5b65c1b50fe4c17a))

### [0.0.10](https://github.com/usepresencia/api-presencia/compare/v0.0.9...v0.0.10) (2026-07-02)

### Bug Fixes

- **ci:** port working project-automation workflow from web-presencia ([e952eab](https://github.com/usepresencia/api-presencia/commit/e952eabb4b46621b03f7a601189d0848d06ec918))
- **whatsapp:** restore embedded_signup value in WhatsAppConnectionType enum ([202ead1](https://github.com/usepresencia/api-presencia/commit/202ead115fb0803e37d087e5876bdedfa41ed53a))
- **whatsapp:** validate webhook signature with META_APP_SECRET ([e5b3aff](https://github.com/usepresencia/api-presencia/commit/e5b3aff35eed18ec90f9d0ee642bd22e588ca48f))

### [0.0.9](https://github.com/usepresencia/api-presencia/compare/v0.0.8...v0.0.9) (2026-06-30)

### Bug Fixes

- adiciona redirect_uri na troca de code por access_token (Meta OAuth) ([9511744](https://github.com/usepresencia/api-presencia/commit/95117441228893ebf17bbae6163a03831b585fc0)), closes [#9](https://github.com/usepresencia/api-presencia/issues/9)
- **ci:** busca PROJECT_ID via GraphQL no project-automation ([00f5f87](https://github.com/usepresencia/api-presencia/commit/00f5f87f2228fe16c41428ce2375d9efc9fe3ec4))

### [0.0.8](https://github.com/usepresencia/api-presencia/compare/v0.0.7...v0.0.8) (2026-06-17)

### Features

- **chat:** add POST /conversation/by-contact/:contactId endpoint ([70b5dbd](https://github.com/usepresencia/api-presencia/commit/70b5dbd816a402082b47173f27f5220f2da2c4a6))

### Bug Fixes

- **auth:** internal users now see all tenants in createSession ([e2b775f](https://github.com/usepresencia/api-presencia/commit/e2b775f81bc228039025b3662f1363a8d37cba7b))

### [0.0.7](https://github.com/usepresencia/api-presencia/compare/v0.0.6...v0.0.7) (2026-06-16)

### Bug Fixes

- **cd:** healthcheck valida a própria API (API_DOMAIN + /api/v1/health) ([878251d](https://github.com/usepresencia/api-presencia/commit/878251de0d8b6530da9e7e1a78a2160028d46398))

### 0.0.6 (2026-06-16)

### Features

- **api:** módulos professional, client e platform ([af858fe](https://github.com/usepresencia/api-presencia/commit/af858fec3ee762cddd604610fa7865a53a9c2027))
- **auth:** adiciona POST /auth/setup-password para primeiro login do web ([bcbdd94](https://github.com/usepresencia/api-presencia/commit/bcbdd94d9b280ff5e3f1daecfdc8ca725489156c))
- **auth:** integrate firestore service to read remote onboarding data ([548f6b7](https://github.com/usepresencia/api-presencia/commit/548f6b73d61dfa9ea01b6608f45e444f1a1adcc5))
- **auth:** valida claim platformRole com zod e centraliza schema ([b1d5f42](https://github.com/usepresencia/api-presencia/commit/b1d5f4267939b36b3e9ffdd9760522280ff03263))
- **core:** add global HTTP exception filter ([e2eb6a1](https://github.com/usepresencia/api-presencia/commit/e2eb6a1de979433a4180298f73951c66aa299014))
- **database:** prisma seeds e scripts (backfill) ([402119b](https://github.com/usepresencia/api-presencia/commit/402119b08a81e62a706f6cfb187769ec8d9f5059))
- **db:** add disabled guard categories and WhatsApp token expiry schema ([442a933](https://github.com/usepresencia/api-presencia/commit/442a9331ed1620b3ec99a197088c63fa191d7ba6))
- **db:** enhance behavior snapshots and audit logs ([4ab4777](https://github.com/usepresencia/api-presencia/commit/4ab4777d1a06027efe41b146feef3a9a7153ad17))
- **diagram:** puml v2 ([247cabc](https://github.com/usepresencia/api-presencia/commit/247cabc186f7d1c2f7733036132098b302adab26))
- **escalation:** support multiple supervisors and broadcast notifications ([9513e83](https://github.com/usepresencia/api-presencia/commit/9513e83c39b8dcc484c0d55290f7bf16f191784c))
- **github:** add auto-label workflow to apply type label from PR title ([5ab3f3b](https://github.com/usepresencia/api-presencia/commit/5ab3f3bf32bbb6b093e246de689dd7b4b8722fcd))
- **github:** add issue templates (bug, feature, task) with required metadata fields ([ce1dd7b](https://github.com/usepresencia/api-presencia/commit/ce1dd7bd816e535cef5a106a22ddbf10fc92efda))
- **github:** add PR metadata check workflow (assignee, milestone, label required) ([55cd2f8](https://github.com/usepresencia/api-presencia/commit/55cd2f8174affec922f8e1759a113970fc8a0318))
- **github:** add project automation workflow to track PRs and issues in kanban ([fea9185](https://github.com/usepresencia/api-presencia/commit/fea91854e8ff04ea64ed11e9b01e8278b51a057b))
- **google:** oauth, webhook e sync do Calendar ([26cda2b](https://github.com/usepresencia/api-presencia/commit/26cda2ba8eebcd809c99c391234f7756f7025247))
- **guards:** implement factual grounding service and refine post-LLM security ([460a84b](https://github.com/usepresencia/api-presencia/commit/460a84b139a980ffc6d4a8eb65ec12a490a12a75))
- **meta:** add Facebook data deletion compliance webhook ([27232c6](https://github.com/usepresencia/api-presencia/commit/27232c6898c4c1f1d7d995f4e3abec6e1f767ef6))
- **platform:** adiciona GET /platform/users/:uid/tenants para o ui-admin ([5f4f337](https://github.com/usepresencia/api-presencia/commit/5f4f3371ceb6e773b9a4052136b97d638112ee46))
- **policy:** harden policy service with write-through cache and audit diffing ([562271e](https://github.com/usepresencia/api-presencia/commit/562271ecccee192687165f95c0f8b6a96f563630))
- **presencia:** add admin controllers, websocket gateway and module wiring ([f0b7b61](https://github.com/usepresencia/api-presencia/commit/f0b7b611b518e54e434ab132c7bb8bc68830061d))
- **presencia:** add content guards and input sanitization layer ([c77bdf7](https://github.com/usepresencia/api-presencia/commit/c77bdf750c98b4cb0dc25584dc5d3d9b48ad64aa))
- **presencia:** add escalation detector, orchestrator and admin notifications ([89d1100](https://github.com/usepresencia/api-presencia/commit/89d11008722906db1a1b23b73346b727ff30f034))
- **presencia:** define domain types for conversations, policies and events ([e61dc4d](https://github.com/usepresencia/api-presencia/commit/e61dc4dd597394d7b11661915d93ed375398b48d))
- **presencia:** engine, eventos, guards, tools e API/ws ([f5730ae](https://github.com/usepresencia/api-presencia/commit/f5730ae9c723dcee2fb5a8d3fd94db71f948cfc1))
- **presencia:** guard regex hardening and per-tenant category disabling ([b6f9549](https://github.com/usepresencia/api-presencia/commit/b6f95497a3abbdcdf54ddf34f5cc36816a680eb1))
- **presencia:** implement ai orchestration with prompt builder, tools executor and history ([b813b88](https://github.com/usepresencia/api-presencia/commit/b813b88b86e4e75b676a5890ba774a420a6fd07c))
- **presencia:** prompt injection hardening and sanitize-tenant-text util ([e639080](https://github.com/usepresencia/api-presencia/commit/e6390803d79b02b2fd7fe560a6e4960c0b6dc975))
- **presencia:** update prompt builder and tool schemas for policy hardening ([f78c7e0](https://github.com/usepresencia/api-presencia/commit/f78c7e01180b55d73e522f8da5883d00437091d9))
- **presencia:** WhatsApp token expiry tracking and renewal event listener ([10f7cd9](https://github.com/usepresencia/api-presencia/commit/10f7cd9c900c152922b238217c27ba92517bfa31))
- **prisma:** add presencia policies, escalation tracking and workspace migrations ([26576f4](https://github.com/usepresencia/api-presencia/commit/26576f4fe7ea8f1470c55b81c9777e0fa1e683c4))
- **provisioning:** configura a lógica de cadastro de usuário no primeiro login ([9d186ae](https://github.com/usepresencia/api-presencia/commit/9d186aefc63028768b682766bacb82913e4accd9))
- **shared:** core (auth, guards, persistência e utilitários) ([ec5eb03](https://github.com/usepresencia/api-presencia/commit/ec5eb03906329a3a0e9a8ed4b6af37b7b4abcde6))
- **shared:** core auth/guards, env schema e persistência ([3e1cb9e](https://github.com/usepresencia/api-presencia/commit/3e1cb9e79d39b273fff099d63df9ec9dd8b84c45))
- **whatsapp:** add channel provider, byoa connection flow and meta webhooks ([61271fb](https://github.com/usepresencia/api-presencia/commit/61271fb71bd8d04fe6d7863721b989398d048c19))
- **whatsapp:** refine connection management and webhook handling ([0708006](https://github.com/usepresencia/api-presencia/commit/0708006ed7b2457c21ee134f77c701102abeb704))

### Bug Fixes

- **ai:** catch Anthropic API errors in ClaudeProvider to prevent SDK error leakage ([1894e55](https://github.com/usepresencia/api-presencia/commit/1894e559c8b31157984dffc2ef2a4e4aea3ede29))
- **auth:** autoriza rotas admin da presencia por role e barra INTERNAL_BILLING ([37d7b7e](https://github.com/usepresencia/api-presencia/commit/37d7b7e26214f17d86af08ab9619d41cedb7845c))
- **auth:** mapeia erros do Firebase em setup-password para 400/403 ([fb50dfe](https://github.com/usepresencia/api-presencia/commit/fb50dfe5622004ff9fc71f333534eacf61c40ffe))
- **auth:** restore platform user bypass in TenantIsolationGuard with SUPPORT fallback ([ac0ecec](https://github.com/usepresencia/api-presencia/commit/ac0ecec10c172fecefe77268155e16c2ffa7af31))
- **auth:** use create+catch for isNewRecord detection and narrow outer catch to Firebase errors only ([9b29761](https://github.com/usepresencia/api-presencia/commit/9b29761dd39382c4005e70bab71968c5a7f6bb72))
- **auth:** warn at startup when CLAIM_SESSION_SECRET unset in development ([c9755a1](https://github.com/usepresencia/api-presencia/commit/c9755a1a7977200ca027bc9dd06030ca1a34c0de))
- **build:** ajuste de configuração prisma ([fd6fd02](https://github.com/usepresencia/api-presencia/commit/fd6fd02f7f3cc6cf2cdb046fb9ae9c5ddd722496))
- **build:** ajuste de env ([13e804d](https://github.com/usepresencia/api-presencia/commit/13e804d524e276c669b5e087215b7bf46a5452fa))
- **build:** ajuste prisma para build em producao ([0e4bc76](https://github.com/usepresencia/api-presencia/commit/0e4bc769f6307dbf46236b500f524eac305d5dbe))
- **cache:** prevent subscribe listener leak and make incrWithTtl atomic via Lua script ([f2d6b77](https://github.com/usepresencia/api-presencia/commit/f2d6b77cf8e65c4bef98b81270260cee9afa3601))
- **cd:** healthcheck valida a própria API (API_DOMAIN + /api/v1/health) ([878251d](https://github.com/usepresencia/api-presencia/commit/878251de0d8b6530da9e7e1a78a2160028d46398))
- **ci:** ajuste de ci build ([78651f4](https://github.com/usepresencia/api-presencia/commit/78651f4bec987a12d73fa141138570640f551322))
- **ci:** ajuste lint ([3dd63ef](https://github.com/usepresencia/api-presencia/commit/3dd63efa2917536cabd7c6f7f6d273ccbbe1fdad))
- **core:** standardize error handling and structured logging ([3d66454](https://github.com/usepresencia/api-presencia/commit/3d66454feeecd1eae56488dd86613b2bf51cc48c))
- **db:** ajuste variaveis de ambientes do prisma config ([eee9f49](https://github.com/usepresencia/api-presencia/commit/eee9f49a265b71df8d823b14283e6dda9abde51c))
- **docker:** disable Redis AOF persistence for cache-only workload ([61ea54d](https://github.com/usepresencia/api-presencia/commit/61ea54d7e67b339f5a9a6e1f9d553a44cc3bad1a))
- **dockerfile:** ajuste dockerfile, buildando sem generate ([3b894da](https://github.com/usepresencia/api-presencia/commit/3b894da36e6c8ed1fda8b9583e48726edc562c10))
- **lint:** replace unsafe any casts with typed assertions and remove unused variable ([788c592](https://github.com/usepresencia/api-presencia/commit/788c59223ff85ec3677db4ae0eb5a6c413ef85d6))
- **permkey:** normalizacao de perma key que fica em linha unica na VPS ([b83e7d5](https://github.com/usepresencia/api-presencia/commit/b83e7d51a2a9688c82c7feb1d50234a4933165a9))
- **presencia:** adiciona FirebaseAuthGuard nas rotas admin de policies e escalations ([4338568](https://github.com/usepresencia/api-presencia/commit/4338568f5fbe7d85492c08214edf192d010ed81d))
- **presencia:** ajuste assistant_tone_value e assistanttone ([eac68ff](https://github.com/usepresencia/api-presencia/commit/eac68ff8978aa2b5e75055c3891358990427167a))
- **presencia:** provisiona política default no tenant.provisioned ([6587ab1](https://github.com/usepresencia/api-presencia/commit/6587ab10d22ac1cef3c5eb4af4454cd8ee0c184c))
- **presencia:** remove toggles de content policy e corrige rotas admin ([c9b0075](https://github.com/usepresencia/api-presencia/commit/c9b0075d165d872fdcaf1b018242040db44d79b8))
- **presencia:** usa eventos REQUEST\_\* no GuardLoggingInterceptor ([3ae9023](https://github.com/usepresencia/api-presencia/commit/3ae9023b08eec9ccb367b5140cf034d41ba50a73))
- **security:** restore bare 'ignore the above' detection in prompt injection filter ([f73ef1c](https://github.com/usepresencia/api-presencia/commit/f73ef1cfa6813f160ccbd6238b3798e12d18a4d0))
- **tsconfig:** add explicit rootDir to satisfy TypeScript 6 requirement ([334216a](https://github.com/usepresencia/api-presencia/commit/334216a11694a450cb1f612725ab6aa4d46e1194))
- **tsconfig:** move tsBuildInfoFile into dist to fix nest start --watch missing dist/main ([9243093](https://github.com/usepresencia/api-presencia/commit/9243093a40d4f6a7e2a64394c2dba8e7c9613d74))
- **tsconfig:** remove deprecated baseUrl, use explicit paths prefix ([bc7364d](https://github.com/usepresencia/api-presencia/commit/bc7364d7b9c340979afef3fb04c68d080c007289))
- **tsconfig:** remove deprecated moduleResolution and normalize module casing ([051d34a](https://github.com/usepresencia/api-presencia/commit/051d34a0331f4da62b70145c75cad940eb41c5fc))
- **typesafe:** correcao de lint, tipagem any e varaiveis não usadas no projeto ([22b3069](https://github.com/usepresencia/api-presencia/commit/22b30693a31d49ac60872dd6f2f7281013caf4c8))
- **utils:** improve phone normalization and security regexes ([5da161b](https://github.com/usepresencia/api-presencia/commit/5da161bbe2dd73cc3a2c7e61409d5f7f8b95dcc7))
- **webhook:** throw InternalServerErrorException in deauthorize when META_APP_SECRET unset ([6eec003](https://github.com/usepresencia/api-presencia/commit/6eec00398791b2dc3a4132ee77b3d9d47afbeb4c))

### 0.0.6 (2026-06-16)

### Features

- **api:** módulos professional, client e platform ([af858fe](https://github.com/usepresencia/api-presencia/commit/af858fec3ee762cddd604610fa7865a53a9c2027))
- **auth:** adiciona POST /auth/setup-password para primeiro login do web ([bcbdd94](https://github.com/usepresencia/api-presencia/commit/bcbdd94d9b280ff5e3f1daecfdc8ca725489156c))
- **auth:** integrate firestore service to read remote onboarding data ([548f6b7](https://github.com/usepresencia/api-presencia/commit/548f6b73d61dfa9ea01b6608f45e444f1a1adcc5))
- **auth:** valida claim platformRole com zod e centraliza schema ([b1d5f42](https://github.com/usepresencia/api-presencia/commit/b1d5f4267939b36b3e9ffdd9760522280ff03263))
- **core:** add global HTTP exception filter ([e2eb6a1](https://github.com/usepresencia/api-presencia/commit/e2eb6a1de979433a4180298f73951c66aa299014))
- **database:** prisma seeds e scripts (backfill) ([402119b](https://github.com/usepresencia/api-presencia/commit/402119b08a81e62a706f6cfb187769ec8d9f5059))
- **db:** add disabled guard categories and WhatsApp token expiry schema ([442a933](https://github.com/usepresencia/api-presencia/commit/442a9331ed1620b3ec99a197088c63fa191d7ba6))
- **db:** enhance behavior snapshots and audit logs ([4ab4777](https://github.com/usepresencia/api-presencia/commit/4ab4777d1a06027efe41b146feef3a9a7153ad17))
- **diagram:** puml v2 ([247cabc](https://github.com/usepresencia/api-presencia/commit/247cabc186f7d1c2f7733036132098b302adab26))
- **escalation:** support multiple supervisors and broadcast notifications ([9513e83](https://github.com/usepresencia/api-presencia/commit/9513e83c39b8dcc484c0d55290f7bf16f191784c))
- **github:** add auto-label workflow to apply type label from PR title ([5ab3f3b](https://github.com/usepresencia/api-presencia/commit/5ab3f3bf32bbb6b093e246de689dd7b4b8722fcd))
- **github:** add issue templates (bug, feature, task) with required metadata fields ([ce1dd7b](https://github.com/usepresencia/api-presencia/commit/ce1dd7bd816e535cef5a106a22ddbf10fc92efda))
- **github:** add PR metadata check workflow (assignee, milestone, label required) ([55cd2f8](https://github.com/usepresencia/api-presencia/commit/55cd2f8174affec922f8e1759a113970fc8a0318))
- **github:** add project automation workflow to track PRs and issues in kanban ([fea9185](https://github.com/usepresencia/api-presencia/commit/fea91854e8ff04ea64ed11e9b01e8278b51a057b))
- **google:** oauth, webhook e sync do Calendar ([26cda2b](https://github.com/usepresencia/api-presencia/commit/26cda2ba8eebcd809c99c391234f7756f7025247))
- **guards:** implement factual grounding service and refine post-LLM security ([460a84b](https://github.com/usepresencia/api-presencia/commit/460a84b139a980ffc6d4a8eb65ec12a490a12a75))
- **meta:** add Facebook data deletion compliance webhook ([27232c6](https://github.com/usepresencia/api-presencia/commit/27232c6898c4c1f1d7d995f4e3abec6e1f767ef6))
- **platform:** adiciona GET /platform/users/:uid/tenants para o ui-admin ([5f4f337](https://github.com/usepresencia/api-presencia/commit/5f4f3371ceb6e773b9a4052136b97d638112ee46))
- **policy:** harden policy service with write-through cache and audit diffing ([562271e](https://github.com/usepresencia/api-presencia/commit/562271ecccee192687165f95c0f8b6a96f563630))
- **presencia:** add admin controllers, websocket gateway and module wiring ([f0b7b61](https://github.com/usepresencia/api-presencia/commit/f0b7b611b518e54e434ab132c7bb8bc68830061d))
- **presencia:** add content guards and input sanitization layer ([c77bdf7](https://github.com/usepresencia/api-presencia/commit/c77bdf750c98b4cb0dc25584dc5d3d9b48ad64aa))
- **presencia:** add escalation detector, orchestrator and admin notifications ([89d1100](https://github.com/usepresencia/api-presencia/commit/89d11008722906db1a1b23b73346b727ff30f034))
- **presencia:** define domain types for conversations, policies and events ([e61dc4d](https://github.com/usepresencia/api-presencia/commit/e61dc4dd597394d7b11661915d93ed375398b48d))
- **presencia:** engine, eventos, guards, tools e API/ws ([f5730ae](https://github.com/usepresencia/api-presencia/commit/f5730ae9c723dcee2fb5a8d3fd94db71f948cfc1))
- **presencia:** guard regex hardening and per-tenant category disabling ([b6f9549](https://github.com/usepresencia/api-presencia/commit/b6f95497a3abbdcdf54ddf34f5cc36816a680eb1))
- **presencia:** implement ai orchestration with prompt builder, tools executor and history ([b813b88](https://github.com/usepresencia/api-presencia/commit/b813b88b86e4e75b676a5890ba774a420a6fd07c))
- **presencia:** prompt injection hardening and sanitize-tenant-text util ([e639080](https://github.com/usepresencia/api-presencia/commit/e6390803d79b02b2fd7fe560a6e4960c0b6dc975))
- **presencia:** update prompt builder and tool schemas for policy hardening ([f78c7e0](https://github.com/usepresencia/api-presencia/commit/f78c7e01180b55d73e522f8da5883d00437091d9))
- **presencia:** WhatsApp token expiry tracking and renewal event listener ([10f7cd9](https://github.com/usepresencia/api-presencia/commit/10f7cd9c900c152922b238217c27ba92517bfa31))
- **prisma:** add presencia policies, escalation tracking and workspace migrations ([26576f4](https://github.com/usepresencia/api-presencia/commit/26576f4fe7ea8f1470c55b81c9777e0fa1e683c4))
- **provisioning:** configura a lógica de cadastro de usuário no primeiro login ([9d186ae](https://github.com/usepresencia/api-presencia/commit/9d186aefc63028768b682766bacb82913e4accd9))
- **shared:** core (auth, guards, persistência e utilitários) ([ec5eb03](https://github.com/usepresencia/api-presencia/commit/ec5eb03906329a3a0e9a8ed4b6af37b7b4abcde6))
- **shared:** core auth/guards, env schema e persistência ([3e1cb9e](https://github.com/usepresencia/api-presencia/commit/3e1cb9e79d39b273fff099d63df9ec9dd8b84c45))
- **whatsapp:** add channel provider, byoa connection flow and meta webhooks ([61271fb](https://github.com/usepresencia/api-presencia/commit/61271fb71bd8d04fe6d7863721b989398d048c19))
- **whatsapp:** refine connection management and webhook handling ([0708006](https://github.com/usepresencia/api-presencia/commit/0708006ed7b2457c21ee134f77c701102abeb704))

### Bug Fixes

- **ai:** catch Anthropic API errors in ClaudeProvider to prevent SDK error leakage ([1894e55](https://github.com/usepresencia/api-presencia/commit/1894e559c8b31157984dffc2ef2a4e4aea3ede29))
- **auth:** autoriza rotas admin da presencia por role e barra INTERNAL_BILLING ([37d7b7e](https://github.com/usepresencia/api-presencia/commit/37d7b7e26214f17d86af08ab9619d41cedb7845c))
- **auth:** mapeia erros do Firebase em setup-password para 400/403 ([fb50dfe](https://github.com/usepresencia/api-presencia/commit/fb50dfe5622004ff9fc71f333534eacf61c40ffe))
- **auth:** restore platform user bypass in TenantIsolationGuard with SUPPORT fallback ([ac0ecec](https://github.com/usepresencia/api-presencia/commit/ac0ecec10c172fecefe77268155e16c2ffa7af31))
- **auth:** use create+catch for isNewRecord detection and narrow outer catch to Firebase errors only ([9b29761](https://github.com/usepresencia/api-presencia/commit/9b29761dd39382c4005e70bab71968c5a7f6bb72))
- **auth:** warn at startup when CLAIM_SESSION_SECRET unset in development ([c9755a1](https://github.com/usepresencia/api-presencia/commit/c9755a1a7977200ca027bc9dd06030ca1a34c0de))
- **build:** ajuste de configuração prisma ([fd6fd02](https://github.com/usepresencia/api-presencia/commit/fd6fd02f7f3cc6cf2cdb046fb9ae9c5ddd722496))
- **build:** ajuste de env ([13e804d](https://github.com/usepresencia/api-presencia/commit/13e804d524e276c669b5e087215b7bf46a5452fa))
- **build:** ajuste prisma para build em producao ([0e4bc76](https://github.com/usepresencia/api-presencia/commit/0e4bc769f6307dbf46236b500f524eac305d5dbe))
- **cache:** prevent subscribe listener leak and make incrWithTtl atomic via Lua script ([f2d6b77](https://github.com/usepresencia/api-presencia/commit/f2d6b77cf8e65c4bef98b81270260cee9afa3601))
- **ci:** ajuste de ci build ([78651f4](https://github.com/usepresencia/api-presencia/commit/78651f4bec987a12d73fa141138570640f551322))
- **ci:** ajuste lint ([3dd63ef](https://github.com/usepresencia/api-presencia/commit/3dd63efa2917536cabd7c6f7f6d273ccbbe1fdad))
- **core:** standardize error handling and structured logging ([3d66454](https://github.com/usepresencia/api-presencia/commit/3d66454feeecd1eae56488dd86613b2bf51cc48c))
- **db:** ajuste variaveis de ambientes do prisma config ([eee9f49](https://github.com/usepresencia/api-presencia/commit/eee9f49a265b71df8d823b14283e6dda9abde51c))
- **docker:** disable Redis AOF persistence for cache-only workload ([61ea54d](https://github.com/usepresencia/api-presencia/commit/61ea54d7e67b339f5a9a6e1f9d553a44cc3bad1a))
- **dockerfile:** ajuste dockerfile, buildando sem generate ([3b894da](https://github.com/usepresencia/api-presencia/commit/3b894da36e6c8ed1fda8b9583e48726edc562c10))
- **lint:** replace unsafe any casts with typed assertions and remove unused variable ([788c592](https://github.com/usepresencia/api-presencia/commit/788c59223ff85ec3677db4ae0eb5a6c413ef85d6))
- **permkey:** normalizacao de perma key que fica em linha unica na VPS ([b83e7d5](https://github.com/usepresencia/api-presencia/commit/b83e7d51a2a9688c82c7feb1d50234a4933165a9))
- **presencia:** adiciona FirebaseAuthGuard nas rotas admin de policies e escalations ([4338568](https://github.com/usepresencia/api-presencia/commit/4338568f5fbe7d85492c08214edf192d010ed81d))
- **presencia:** ajuste assistant_tone_value e assistanttone ([eac68ff](https://github.com/usepresencia/api-presencia/commit/eac68ff8978aa2b5e75055c3891358990427167a))
- **presencia:** provisiona política default no tenant.provisioned ([6587ab1](https://github.com/usepresencia/api-presencia/commit/6587ab10d22ac1cef3c5eb4af4454cd8ee0c184c))
- **presencia:** remove toggles de content policy e corrige rotas admin ([c9b0075](https://github.com/usepresencia/api-presencia/commit/c9b0075d165d872fdcaf1b018242040db44d79b8))
- **presencia:** usa eventos REQUEST\_\* no GuardLoggingInterceptor ([3ae9023](https://github.com/usepresencia/api-presencia/commit/3ae9023b08eec9ccb367b5140cf034d41ba50a73))
- **security:** restore bare 'ignore the above' detection in prompt injection filter ([f73ef1c](https://github.com/usepresencia/api-presencia/commit/f73ef1cfa6813f160ccbd6238b3798e12d18a4d0))
- **tsconfig:** add explicit rootDir to satisfy TypeScript 6 requirement ([334216a](https://github.com/usepresencia/api-presencia/commit/334216a11694a450cb1f612725ab6aa4d46e1194))
- **tsconfig:** move tsBuildInfoFile into dist to fix nest start --watch missing dist/main ([9243093](https://github.com/usepresencia/api-presencia/commit/9243093a40d4f6a7e2a64394c2dba8e7c9613d74))
- **tsconfig:** remove deprecated baseUrl, use explicit paths prefix ([bc7364d](https://github.com/usepresencia/api-presencia/commit/bc7364d7b9c340979afef3fb04c68d080c007289))
- **tsconfig:** remove deprecated moduleResolution and normalize module casing ([051d34a](https://github.com/usepresencia/api-presencia/commit/051d34a0331f4da62b70145c75cad940eb41c5fc))
- **typesafe:** correcao de lint, tipagem any e varaiveis não usadas no projeto ([22b3069](https://github.com/usepresencia/api-presencia/commit/22b30693a31d49ac60872dd6f2f7281013caf4c8))
- **utils:** improve phone normalization and security regexes ([5da161b](https://github.com/usepresencia/api-presencia/commit/5da161bbe2dd73cc3a2c7e61409d5f7f8b95dcc7))
- **webhook:** throw InternalServerErrorException in deauthorize when META_APP_SECRET unset ([6eec003](https://github.com/usepresencia/api-presencia/commit/6eec00398791b2dc3a4132ee77b3d9d47afbeb4c))
