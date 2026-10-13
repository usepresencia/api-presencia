/**
 * Grava erros 5xx da API em `logs/{correlationId}/entries` no Firestore, o
 * mesmo lugar lido pela tela de Logs do web-admin-console. Melhor esforço:
 * nunca lança e nunca grava corpo, cabeçalhos, query string ou tokens.
 * @module shared/infrastructure/logging
 */
import { Injectable, Logger } from '@nestjs/common';
import { firebaseFirestore } from '@/shared/infrastructure/auth/firebase.config';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

const MAX_MESSAGE = 2000;
const MAX_STACK = 8000;

export interface ApiErrorLogInput {
    correlationId: string;
    message: string;
    stack?: string;
    code: string;
    status: number;
    method: string;
    /** Padrão da rota no Express, ex.: `/api/v1/platform/tenants/:id/members`. */
    route?: string;
    /** Caminho real, sem query string. */
    path: string;
    tenantId?: string;
    userUid?: string;
}

@Injectable()
export class ErrorLogWriter {
    private readonly logger = new Logger(ErrorLogWriter.name);

    constructor(private readonly prisma: PrismaService) {}

    async write(input: ApiErrorLogInput): Promise<void> {
        try {
            const tenant = await this.lookupTenant(input.tenantId);
            const now = new Date().toISOString();
            const entry = withoutUndefined({
                level: 'error',
                source: 'api',
                module: 'api-presencia',
                message: input.message.slice(0, MAX_MESSAGE),
                stack: input.stack?.slice(0, MAX_STACK),
                code: input.code,
                correlationId: input.correlationId,
                tenantId: input.tenantId,
                tenantSlug: tenant?.slug ?? undefined,
                tenantName: tenant?.name,
                userUid: input.userUid,
                context: withoutUndefined({
                    method: input.method,
                    route: input.route,
                    url: input.path,
                    status: input.status,
                }),
                timestamp: now,
                savedAt: now,
            });
            await firebaseFirestore()
                .collection('logs')
                .doc(input.correlationId)
                .collection('entries')
                .add(entry);
        } catch (err) {
            this.logger.warn(`Falha ao gravar log de erro ${input.correlationId}: ${String(err)}`);
        }
    }

    private async lookupTenant(
        tenantId: string | undefined,
    ): Promise<{ slug: string | null; name: string } | null> {
        if (!tenantId) return null;
        try {
            return await this.prisma.tenant.findUnique({
                where: { id: tenantId },
                select: { slug: true, name: true },
            });
        } catch {
            return null;
        }
    }
}

export type ErrorLogSink = Pick<ErrorLogWriter, 'write'>;

/** O Firestore rejeita campos `undefined`; remove-os antes de gravar. */
function withoutUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
    return Object.fromEntries(
        Object.entries(obj).filter(([, value]) => value !== undefined),
    ) as Partial<T>;
}
