/**
 * Utilitários para tratamento de erros do Prisma ORM.
 * @module shared/utils/prisma
 */

/**
 * Suprime erros de violação de constraint única (P2002) do Prisma.
 * Útil em upserts paralelos onde a corrida pode gerar duplicatas transitórias.
 * Propaga qualquer outro tipo de erro.
 *
 * @param err - Erro capturado no catch
 * @throws Qualquer erro que não seja P2002
 */
export function ignoreUniqueConstraint(err: unknown): void {
    const isUniqueConstraint =
        err instanceof Error && 'code' in err && (err as { code: string }).code === 'P2002';
    if (!isUniqueConstraint) throw err;
}
