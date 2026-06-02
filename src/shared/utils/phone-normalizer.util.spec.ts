import {
    normalizePhoneNumber,
    arePhoneNumbersEqual,
    getPhoneDigits,
} from './phone-normalizer.util';

describe('PhoneNormalizer', () => {
    describe('normalizePhoneNumber', () => {
        describe('Números brasileiros móvel (11 dígitos)', () => {
            it('deve adicionar 9 se não tiver (formato +55 AA CCCCCCCC)', () => {
                expect(normalizePhoneNumber('+554588383189')).toBe('+5545988383189');
            });

            it('deve manter 9 se já tiver (formato +55 AA 9 CCCCCCCC)', () => {
                expect(normalizePhoneNumber('+5545988383189')).toBe('+5545988383189');
            });

            it('deve adicionar código de país e 9 (11 dígitos sem +)', () => {
                expect(normalizePhoneNumber('45988383189')).toBe('+5545988383189');
            });

            it('deve lidar com formatação (45) 98838-3189', () => {
                expect(normalizePhoneNumber('(45) 98838-3189')).toBe('+5545988383189');
            });

            it('deve lidar com formatação sem 9: (45) 8838-3189', () => {
                expect(normalizePhoneNumber('(45) 8838-3189')).toBe('+5545988383189');
            });

            it('deve lidar com 12 dígitos começando com 55 (sem 9)', () => {
                expect(normalizePhoneNumber('554588383189')).toBe('+5545988383189');
            });

            it('deve lidar com 13 dígitos começando com 55 (com 9)', () => {
                expect(normalizePhoneNumber('5545988383189')).toBe('+5545988383189');
            });

            it('deve lidar com espaços e hífens', () => {
                expect(normalizePhoneNumber('+55 45 9 8838-3189')).toBe('+5545988383189');
            });

            it('deve lidar com parênteses', () => {
                expect(normalizePhoneNumber('+55 (45) 98838-3189')).toBe('+5545988383189');
            });
        });

        describe('Números brasileiros fixo (10 dígitos)', () => {
            it('deve adicionar código de país', () => {
                expect(normalizePhoneNumber('4538383189')).toBe('+554538383189');
            });

            it('deve lidar com formatação: (45) 3838-3189', () => {
                expect(normalizePhoneNumber('(45) 3838-3189')).toBe('+554538383189');
            });

            it('deve lidar com + já presente', () => {
                expect(normalizePhoneNumber('+554538383189')).toBe('+554538383189');
            });
        });

        describe('Casos extremos', () => {
            it('deve retornar string vazia para null', () => {
                expect(normalizePhoneNumber(null)).toBe('');
            });

            it('deve retornar string vazia para undefined', () => {
                expect(normalizePhoneNumber(undefined)).toBe('');
            });

            it('deve retornar string vazia para vazio', () => {
                expect(normalizePhoneNumber('')).toBe('');
            });

            it('deve retornar string vazia para apenas caracteres especiais', () => {
                expect(normalizePhoneNumber('()- ')).toBe('');
            });

            it('deve retornar dígitos se tiver menos de 10', () => {
                expect(normalizePhoneNumber('123456')).toBe('123456');
            });

            it('deve lidar com números muito longos (mais de 13 dígitos)', () => {
                expect(normalizePhoneNumber('55459883831891234')).toBe('+55459883831891234');
            });
        });

        describe('Números internacionais', () => {
            it('deve lidar com números dos EUA', () => {
                expect(normalizePhoneNumber('+1-555-123-4567')).toBe('+15551234567');
            });

            it('deve lidar com números da Argentina', () => {
                expect(normalizePhoneNumber('+54-11-1234-5678')).toBe('+541112345678');
            });
        });

        describe('Variações de formato comum no Brasil', () => {
            it('formato comum: +55 45 98838-3189', () => {
                expect(normalizePhoneNumber('+55 45 98838-3189')).toBe('+5545988383189');
            });

            it('formato comum (sem 9): +55 45 8838-3189', () => {
                expect(normalizePhoneNumber('+55 45 8838-3189')).toBe('+5545988383189');
            });

            it('formato WhatsApp: 554588383189', () => {
                expect(normalizePhoneNumber('554588383189')).toBe('+5545988383189');
            });

            it('formato WhatsApp com 5º dígito 9: 554591250393 → +5545991250393', () => {
                expect(normalizePhoneNumber('554591250393')).toBe('+5545991250393');
            });

            it('formato WhatsApp com 5º dígito 9: 554598025110 → +5545998025110', () => {
                expect(normalizePhoneNumber('554598025110')).toBe('+5545998025110');
            });
        });
    });

    describe('arePhoneNumbersEqual', () => {
        it('deve comparar números com formatos diferentes', () => {
            expect(arePhoneNumbersEqual('+554588383189', '+5545988383189')).toBe(true);
        });

        it('deve considerar diferentes se realmente forem diferentes', () => {
            expect(arePhoneNumbersEqual('+554588383189', '+554588383190')).toBe(false);
        });

        it('deve lidar com null', () => {
            expect(arePhoneNumbersEqual(null, '+5545988383189')).toBe(false);
            expect(arePhoneNumbersEqual('+5545988383189', null)).toBe(false);
            expect(arePhoneNumbersEqual(null, null)).toBe(true);
        });

        it('deve lidar com undefined', () => {
            expect(arePhoneNumbersEqual(undefined, '+5545988383189')).toBe(false);
            expect(arePhoneNumbersEqual('+5545988383189', undefined)).toBe(false);
            expect(arePhoneNumbersEqual(undefined, undefined)).toBe(true);
        });

        it('deve comparar com formatação diferente', () => {
            expect(arePhoneNumbersEqual('(45) 98838-3189', '+55 45 9 8838-3189')).toBe(true);
        });

        it('deve comparar com sem 9 vs com 9', () => {
            expect(arePhoneNumbersEqual('+55 45 8838-3189', '(45) 98838-3189')).toBe(true);
        });
    });

    describe('getPhoneDigits', () => {
        it('deve extrair apenas dígitos', () => {
            expect(getPhoneDigits('+55 45 98838-3189')).toBe('5545988383189');
        });

        it('deve lidar com null', () => {
            expect(getPhoneDigits(null)).toBe('');
        });

        it('deve lidar com undefined', () => {
            expect(getPhoneDigits(undefined)).toBe('');
        });

        it('deve lidar com string vazia', () => {
            expect(getPhoneDigits('')).toBe('');
        });

        it('deve remover todos os caracteres especiais', () => {
            expect(getPhoneDigits('(45) 98838-3189')).toBe('45988383189');
        });
    });
});
