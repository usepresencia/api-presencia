/**
 * Re-export de compatibilidade: padrões e helpers agora vivem em `./patterns.ts`.
 * Arquivo mantido apenas para minimizar churn em consumidores já existentes.
 *
 * @deprecated Importe diretamente de `./patterns.ts`.
 */
export {
    CONTENT_CATEGORY_PATTERNS,
    CONTENT_CATEGORY_PATTERNS_OUTPUT,
    matchesCategory,
    matchesCategoryOutput,
} from './patterns';
