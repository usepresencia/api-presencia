/**
 * Value object: user email.
 * Domain rule: valid format.
 */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class Email {
    private constructor(private readonly value: string) {}

    static create(value: string): Email {
        const trimmed = value?.trim();
        if (!trimmed) {
            throw new Error('E-mail é obrigatório');
        }
        if (!EMAIL_REGEX.test(trimmed)) {
            throw new Error('E-mail inválido');
        }
        return new Email(trimmed.toLowerCase());
    }

    getValue(): string {
        return this.value;
    }
}
