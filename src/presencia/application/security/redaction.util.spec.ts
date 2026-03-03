import { redactTextPII } from './redaction.util';

describe('redactTextPII', () => {
    it('should redact emails', () => {
        const input = 'Meu email é teste@example.com, pode usar.';
        const out = redactTextPII(input);
        expect(out).not.toContain('teste@example.com');
        expect(out).toContain('[email_redacted]');
    });

    it('should redact phone-like patterns', () => {
        const input = 'Telefone: +55 11 99999-0000 ou (11) 2345-6789.';
        const out = redactTextPII(input);
        expect(out).toContain('[phone_redacted]');
    });

    it('should redact CPF and CNPJ', () => {
        const input = 'CPF 123.456.789-10 e CNPJ 12.345.678/0001-90';
        const out = redactTextPII(input);
        expect(out).toContain('[cpf_redacted]');
        expect(out).toContain('[cnpj_redacted]');
    });
});
