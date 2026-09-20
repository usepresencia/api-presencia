/**
 * Formata um valor monetário bruto (number) no padrão brasileiro: vírgula como
 * separador decimal, ponto como separador de milhar, sempre 2 casas decimais.
 *
 * Cobre tanto valores redondos quanto valores quebrados — o resultado sempre
 * tem 2 casas decimais, mesmo quando o valor de entrada não tem nenhuma.
 *
 * Exemplos:
 * 40        → "R$ 40,00"
 * 49.9      → "R$ 49,90"
 * 1234.5    → "R$ 1.234,50"
 * 1234567   → "R$ 1.234.567,00"
 *
 * @param value - Valor bruto, ex.: `service.getPriceValue()`. Não-finito ou negativo lança erro.
 * @returns String formatada, ex.: "R$ 40,00"
 */
export function formatCurrencyBRL(value: number): string {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error('Valor monetário inválido');
    }
    if (value < 0) {
        throw new Error('Valor monetário não pode ser negativo');
    }

    // Arredonda pra 2 casas decimais antes de formatar — evita que erro de ponto
    // flutuante bruto (ex.: 40.005 armazenado como 40.00499999...) vaze pro texto.
    const rounded = Math.round(value * 100) / 100;
    const [integerPart, decimalPart] = rounded.toFixed(2).split('.');
    const integerWithThousands = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

    return `R$ ${integerWithThousands},${decimalPart}`;
}
