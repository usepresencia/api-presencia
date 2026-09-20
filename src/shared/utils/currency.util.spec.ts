import { formatCurrencyBRL } from './currency.util';

describe('formatCurrencyBRL', () => {
    it('formata valor redondo com centavos zerados', () => {
        expect(formatCurrencyBRL(40)).toBe('R$ 40,00');
    });

    it('formata valor zero', () => {
        expect(formatCurrencyBRL(0)).toBe('R$ 0,00');
    });

    it('formata valor quebrado com 1 casa decimal', () => {
        expect(formatCurrencyBRL(49.9)).toBe('R$ 49,90');
    });

    it('formata valor quebrado com 2 casas decimais', () => {
        expect(formatCurrencyBRL(49.99)).toBe('R$ 49,99');
    });

    it('formata valor com separador de milhar', () => {
        expect(formatCurrencyBRL(1234.5)).toBe('R$ 1.234,50');
    });

    it('formata valor com múltiplos separadores de milhar', () => {
        expect(formatCurrencyBRL(1234567)).toBe('R$ 1.234.567,00');
    });

    it('arredonda pra 2 casas decimais em vez de truncar', () => {
        expect(formatCurrencyBRL(40.005)).toBe('R$ 40,01');
        expect(formatCurrencyBRL(40.004)).toBe('R$ 40,00');
    });

    it('lança erro para valor negativo', () => {
        expect(() => formatCurrencyBRL(-10)).toThrow('não pode ser negativo');
    });

    it('lança erro para NaN', () => {
        expect(() => formatCurrencyBRL(NaN)).toThrow('inválido');
    });

    it('lança erro para valor não-finito', () => {
        expect(() => formatCurrencyBRL(Infinity)).toThrow('inválido');
    });
});
