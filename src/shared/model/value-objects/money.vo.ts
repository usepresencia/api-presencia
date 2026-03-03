/**
 * Value object: monetary value.
 * Rule: non-negative value (for price, etc.).
 */
export class Money {
    private constructor(private readonly value: number) {}

    static create(value: number): Money {
        if (typeof value !== 'number' || Number.isNaN(value)) {
            throw new Error('Valor monetário inválido');
        }
        if (value < 0) {
            throw new Error('Valor não pode ser negativo');
        }
        return new Money(Math.round(value * 100) / 100);
    }

    getValue(): number {
        return this.value;
    }
}
