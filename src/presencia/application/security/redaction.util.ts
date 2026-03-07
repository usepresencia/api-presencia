const EMAIL_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
// Telefone em formato E.164 (+5511999999999) ou números brasileiros comuns com 10–11 dígitos
const PHONE_REGEX = /(\+?\d{2,3}\s?)?(\(?\d{2}\)?\s?)?(\d{4,5}[-\s]?\d{4})/g;
// CPF/CNPJ bem simples (apenas padrão com pontuação)
const CPF_REGEX = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g;
const CNPJ_REGEX = /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g;

export interface RedactionOptions {
    maskEmail?: boolean;
    maskPhone?: boolean;
    maskCpfCnpj?: boolean;
}

const DEFAULT_OPTIONS: Required<RedactionOptions> = {
    maskEmail: true,
    maskPhone: true,
    maskCpfCnpj: true,
};

/**
 * Aplica redaction básica de PII em texto livre antes de enviar ao LLM.
 * Foco em emails, telefones e CPF/CNPJ em formato comum.
 */
export function redactTextPII(text: string, options?: RedactionOptions): string {
    if (!text) return text;
    const opts = { ...DEFAULT_OPTIONS, ...(options ?? {}) };

    let result = text;

    if (opts.maskEmail) {
        result = result.replace(EMAIL_REGEX, '[email_redacted]');
    }
    if (opts.maskPhone) {
        result = result.replace(PHONE_REGEX, '[phone_redacted]');
    }
    if (opts.maskCpfCnpj) {
        result = result.replace(CPF_REGEX, '[cpf_redacted]');
        result = result.replace(CNPJ_REGEX, '[cnpj_redacted]');
    }

    return result;
}
