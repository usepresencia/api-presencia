/**
 * safe-error.serializer.ts
 *
 * Utilitário para serializar erros de forma segura antes de passar ao logger.
 *
 * Garantias de segurança:
 * - Remove campos sensíveis: config, request, response.headers.authorization, cause recursivo
 * - Em NODE_ENV=production: omite stack trace completo
 * - Em NODE_ENV=development: mantém stack para debugging
 * - Trunca message a 500 chars para evitar log spam
 *
 * @usage
 * ```ts
 * this.logger.error('[FAIL]: ...', serializeError(err));
 * ```
 *
 * @author Agendaflow
 */

const MAX_MESSAGE_LENGTH = 500;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

export interface SerializedError {
    name: string;
    code?: string;
    message: string;
    stack?: string;
}

/**
 * Serializa um erro de forma segura para logging.
 * Remove campos sensíveis e opcionalmente o stack trace em produção.
 */
export function serializeError(err: unknown): SerializedError {
    if (!err) {
        return { name: 'UnknownError', message: 'No error information available' };
    }

    if (typeof err === 'string') {
        return {
            name: 'Error',
            message: err.slice(0, MAX_MESSAGE_LENGTH),
        };
    }

    if (!(err instanceof Error) && typeof err === 'object') {
        return {
            name: 'Error',
            message: JSON.stringify(stripSensitiveFields(err as Record<string, unknown>)).slice(
                0,
                MAX_MESSAGE_LENGTH,
            ),
        };
    }

    const error = err as Error & {
        code?: string;
        config?: unknown;
        request?: unknown;
        response?: { headers?: Record<string, string> };
        cause?: unknown;
    };

    const serialized: SerializedError = {
        name: error.name ?? 'Error',
        message: (error.message ?? 'Unknown error').slice(0, MAX_MESSAGE_LENGTH),
    };

    if (error.code) {
        serialized.code = error.code;
    }

    if (!IS_PRODUCTION && error.stack) {
        // Only expose stack in non-production environments
        serialized.stack = error.stack;
    }

    return serialized;
}

/**
 * Remove campos sensíveis de um objeto de erro arbitrário.
 */
function stripSensitiveFields(obj: Record<string, unknown>): Record<string, unknown> {
    const SENSITIVE_KEYS = new Set(['config', 'request', 'authorization', 'cause']);
    const result: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(obj)) {
        if (SENSITIVE_KEYS.has(key.toLowerCase())) {
            continue;
        }

        // Sanitize response object: remove auth headers
        if (key === 'response' && value && typeof value === 'object') {
            const response = value as Record<string, unknown>;
            const sanitizedResponse: Record<string, unknown> = {};
            for (const [rk, rv] of Object.entries(response)) {
                if (rk === 'headers' && rv && typeof rv === 'object') {
                    const headers = rv as Record<string, string>;
                    const sanitizedHeaders: Record<string, string> = {};
                    for (const [hk, hv] of Object.entries(headers)) {
                        if (hk.toLowerCase() === 'authorization') continue;
                        sanitizedHeaders[hk] = hv;
                    }
                    sanitizedResponse[rk] = sanitizedHeaders;
                } else {
                    sanitizedResponse[rk] = rv;
                }
            }
            result[key] = sanitizedResponse;
            continue;
        }

        result[key] = value;
    }

    return result;
}
