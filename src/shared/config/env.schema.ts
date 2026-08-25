import { z } from 'zod';

/**
 * Schema Zod das variáveis de ambiente da API.
 * Validação no bootstrap garante falha rápida se algo obrigatório faltar.
 * @module shared/config
 * @author Presencia <@presencia.com.br>
 */

export const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().default(3333),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    PG_POOL_MAX: z.coerce.number().default(10),

    REDIS_URL: z.string().min(1, 'REDIS_URL is required'),

    FIREBASE_PROJECT_ID: z.string().min(1, 'FIREBASE_PROJECT_ID is required'),
    FIREBASE_CLIENT_EMAIL: z.string().min(1, 'FIREBASE_CLIENT_EMAIL is required'),
    FIREBASE_PRIVATE_KEY: z.string().min(1, 'FIREBASE_PRIVATE_KEY is required'),

    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),

    NGROK_AUTHTOKEN: z.string().optional(),

    META_APP_ID: z.string().optional(),
    META_APP_SECRET: z.string().optional(),
    META_CONFIG_ID: z.string().optional(),
    META_REDIRECT_URI: z.string().optional(),
    META_SYSTEM_USER_TOKEN: z.string().optional(),
    META_PLATFORM_WABA_ID: z.string().optional(),
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional(),
    PLATFORM_ALERTS_TENANT_ID: z.string().optional(),
    OUVIDORIA_MUNICIPAL_URL: z.string().optional(),
    OUVIDORIA_INGEST_SECRET: z.string().optional(),

    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    GOOGLE_REDIRECT_URI: z.string().optional(),
    GOOGLE_WEBHOOK_BASE_URL: z.string().optional(),
    FRONTEND_URL: z.string().default('http://localhost:3000'),

    FIREBASE_WEB_API_KEY: z.string().optional(),

    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().default('gpt-4o-mini'),

    AI_PROVIDER: z.enum(['openai', 'anthropic']).default('openai'),

    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_MODEL: z.string().default('claude-haiku-4-5-20251001'),

    DEBUG_AVAILABILITY: z
        .string()
        .optional()
        .transform(v => v === '1' || v === 'true'),

    // Segredo compartilhado para o endpoint POST /auth/claim.
    // O serviço de pagamento deve enviar este valor no header X-Internal-Secret.
    CLAIM_SESSION_SECRET: z.string().optional(),

    // Chave de criptografia de credenciais em repouso (AES-256-GCM).
    // 32 bytes em hexadecimal (64 caracteres). Gere com: openssl rand -hex 32
    ENCRYPTION_KEY: z
        .string()
        .regex(/^[0-9a-fA-F]{64}$/, 'ENCRYPTION_KEY deve ter 64 caracteres hexadecimais (32 bytes)')
        .optional(),

    // Origens permitidas para CORS (separadas por vírgula).
    CORS_ALLOWED_ORIGINS: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

function stripPrivateKey(key: string): string {
    return key.replace(/\\n/g, '\n');
}

/**
 * Parse e valida process.env. Lança ZodError se obrigatórios faltando.
 * Usado no ConfigModule.load e em scripts que precisam do mesmo schema.
 */
export function parseEnv(env: NodeJS.ProcessEnv = process.env): Env {
    const parsed = envSchema.safeParse({
        ...env,
        FIREBASE_PRIVATE_KEY: env.FIREBASE_PRIVATE_KEY
            ? stripPrivateKey(env.FIREBASE_PRIVATE_KEY)
            : env.FIREBASE_PRIVATE_KEY,
    });
    if (!parsed.success) {
        const msg = parsed.error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join('; ');
        throw new Error(`Invalid environment: ${msg}`);
    }
    return parsed.data;
}
