/**
 * TurnAccumulator
 *
 * Acumula operações de tracking de ferramentas em memória durante um turno da IA,
 * reduzindo de ~N round-trips (1 por execução de ferramenta) para 1–2 round-trips
 * ao flush no fim do turno.
 *
 * Ciclo de vida:
 *   1. Instanciar antes do while-loop de ferramentas
 *   2. Chamar `trackToolUsed` / `trackToolFailure` dentro do loop (sem await)
 *   3. Chamar `ConversationStateManagerService.flushTurnAccumulator()` após o loop
 *
 * Nota: é um objeto de valor por turno — não é injectable e não persiste entre turnos.
 *
 * @module presencia/application
 * Sprint 2 #2.10
 */

export class TurnAccumulator {
    private readonly _toolsUsed: string[] = [];
    private readonly _failureCounts: Map<string, number> = new Map();

    /** Registra uma execução de ferramenta (independente de sucesso/falha). */
    trackToolUsed(toolName: string): void {
        this._toolsUsed.push(toolName);
    }

    /** Registra uma falha para a ferramenta. Acumula por ocorrência. */
    trackToolFailure(toolName: string): void {
        this._failureCounts.set(toolName, (this._failureCounts.get(toolName) ?? 0) + 1);
    }

    /** Lista de todas as ferramentas usadas no turno (em ordem de execução). */
    get toolsUsed(): readonly string[] {
        return this._toolsUsed;
    }

    /**
     * Mapa de falhas acumuladas: `toolName → contagem total de falhas no turno`.
     * Usar no flush para chamar `incrementToolFailureBy` uma vez por ferramenta única.
     */
    get failureCounts(): ReadonlyMap<string, number> {
        return this._failureCounts;
    }

    /** True se há alguma dado a persistir. Evita flush desnecessário em turnos sem ferramentas. */
    get hasAnyData(): boolean {
        return this._toolsUsed.length > 0 || this._failureCounts.size > 0;
    }
}
