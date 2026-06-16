import type { LogLevel } from '@nestjs/common';

/**
 * Resolve os níveis de log habilitados conforme o ambiente.
 *
 * - **Produção:** apenas `fatal`/`error`/`warn`/`log`. Os níveis `debug` e
 *   `verbose` são observabilidade de desenvolvimento (cache hits, transições de
 *   estado, traços de execução) e poluiriam os logs de produção.
 * - **Demais ambientes:** todos os níveis, incluindo `debug` e `verbose`.
 *
 * @param nodeEnv valor de `process.env.NODE_ENV`
 */
export function resolveLogLevels(nodeEnv: string | undefined): LogLevel[] {
    const base: LogLevel[] = ['fatal', 'error', 'warn', 'log'];

    if (nodeEnv === 'production') {
        return base;
    }

    return [...base, 'debug', 'verbose'];
}
