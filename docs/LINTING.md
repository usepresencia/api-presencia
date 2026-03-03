## Lint e formatação

- **Rodar ESLint (código TypeScript/JavaScript)**
    - Comando: `npm run lint`
    - O comando roda `eslint src/**/*.{ts,js}` usando a configuração de `eslint.config.mjs`.
    - Atualmente, erros de lint quebram o build; warnings (por exemplo `@typescript-eslint/no-unsafe-argument` em alguns pontos específicos) são permitidos, mas devem ser tratados com cuidado em código novo.

- **Rodar Prettier em modo correção**
    - Comando: `npm run format`
    - Formata arquivos `js,ts,jsx,tsx,json,md,yml,yaml` em todo o repositório.

- **Checar formatação (usado no CI)**
    - Comando local equivalente ao CI:
        - `npx prettier "**/*.{css,scss,yaml,yml,ts,js,jsx,tsx,json,md}" --check`
    - O workflow de CI (`.github/workflows/ci.yaml`) roda exatamente esse comando após `npm run lint`.

- **Política de erros vs warnings**
    - **Errors** de ESLint devem ser corrigidos antes do merge.
    - **Warnings** são usados para sinalizar riscos (por exemplo, uso de `any` em integrações e guards); código novo deve evitar introduzir novos warnings sempre que possível.
    - Se uma regra estiver conflitando com uma decisão de design, a regra deve ser ajustada centralmente em `eslint.config.mjs` ou, em último caso, desabilitada localmente com `// eslint-disable-next-line <regra>` com justificativa clara.
