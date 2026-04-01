import { z } from 'zod';

/**
 * Schema Zod das variáveis de ambiente da API.
 * Validação no bootstrap garante falha rápida se algo obrigatório faltar.
 * @module shared/config
 * @author Agendaflow <@agendaflow.com.br>
 */

export const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().default(3333),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    PG_POOL_MAX: z.coerce.number().default(10),

    FIREBASE_PROJECT_ID: z.string().min(1, 'FIREBASE_PROJECT_ID is required'),
    FIREBASE_CLIENT_EMAIL: z.string().min(1, 'FIREBASE_CLIENT_EMAIL is required'),
    FIREBASE_PRIVATE_KEY: z.string().min(1, 'FIREBASE_PRIVATE_KEY is required'),

    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),

    NGROK_AUTHTOKEN: z.string().optional(),

    META_APP_ID: z.string().optional(),
    META_APP_SECRET: z.string().optional(),
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional(),

    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    GOOGLE_REDIRECT_URI: z.string().optional(),

    FIREBASE_WEB_API_KEY: z.string().optional(),

    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().default('gpt-4o-mini'),

    DEBUG_AVAILABILITY: z
        .string()
        .optional()
        .transform(v => v === '1' || v === 'true'),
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
