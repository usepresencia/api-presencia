/**
 * Normaliza números de telefone para formato padrão E.164 com 9 para móvel brasileiro
 *
 * Exemplos:
 * +554588383189      → +5545988383189  (sem 9 → com 9)
 * +5545988383189     → +5545988383189  (já normalizado)
 * 5545988383189      → +5545988383189  (sem +)
 * 554588383189       → +5545988383189  (12 dígitos sem +)
 * 45 98838-3189      → +5545988383189  (formatado)
 *
 * @param phone - Número de telefone em qualquer formato
 * @returns Número normalizado no formato +55AACNNNNNNNNN (com 9 para móvel)
 */
export function normalizePhoneNumber(phone: string | null | undefined): string {
    if (!phone) return '';

    // Remove caracteres não-numéricos
    const digits = phone.replace(/\D/g, '');

    // Sem dígitos válidos
    if (!digits) return '';

    // Se tem menos de 10 dígitos, retornar como está
    if (digits.length < 10) return digits;

    // Se tem exatamente 10 dígitos (pode ser fixo ou móvel sem o 9)
    // Fixo: AA + 2CCCCCCCC (começa com 2-5)
    // Móvel sem 9: AA + 8CCCCCCCC ou AA + 9CCCCCCCC (começa com 6-9)
    if (digits.length === 10) {
        const areaCode = digits.substring(0, 2);
        const firstDigit = digits[2];
        const rest = digits.substring(2);

        // Se começa com 6, 7, 8, 9 → é móvel e falta o 9
        if (['6', '7', '8', '9'].includes(firstDigit)) {
            return `+55${areaCode}9${rest}`;
        }
        // Se começa com 2, 3, 4, 5 → é fixo
        return `+55${digits}`;
    }

    // Se tem 11 dígitos (móvel brasileiro AA9CCCCCCCC ou número internacional)
    if (digits.length === 11) {
        // Se começa com 55, é brasileiro
        if (digits.startsWith('55')) {
            return `+${digits}`;
        }
        // Se começa com 1 e tem 11 dígitos, é provavelmente EUA (1 + 10 digits)
        if (digits.startsWith('1')) {
            return `+${digits}`;
        }
        // Se começa com 2-9, verifica se é área brasileira (11-99)
        const areaCode = parseInt(digits.substring(0, 2), 10);
        if (areaCode >= 11 && areaCode <= 99) {
            return `+55${digits}`;
        }
        // Fallback: assumir internacional
        return `+${digits}`;
    }

    // Se tem 12 dígitos, pode ser:
    // 1. 55 + AA + número sem o 9 (móvel) ou fixo
    // 2. Outro código de país (ex: +1, +54)
    if (digits.length === 12) {
        if (digits.startsWith('55')) {
            const areaCode = digits.substring(2, 4); // AA (ex: 45)
            const firstDigit = digits[4]; // primeiro dígito após DDD (ex: 8)
            const rest = digits.substring(4); // restante (ex: 8838-3189)

            // Se começa com 6, 7, 8, 9 → é móvel sem o 9º dígito, adicionar
            // (se já tivesse o 9º dígito, o número teria 13 dígitos, não 12)
            if (['6', '7', '8', '9'].includes(firstDigit)) {
                return `+55${areaCode}9${rest}`;
            }
            // Se é 9 ou 2-5, já está correto (móvel com 9 ou fixo)
            return `+${digits}`;
        }
        // Outro código de país, retorna com +
        return `+${digits}`;
    }

    // Se tem 13+ dígitos
    if (digits.length >= 13) {
        // Se começa com 55 (Brasil), já tem país
        if (digits.startsWith('55')) {
            return `+${digits}`;
        }
        // Outro código de país, retorna com +
        return `+${digits}`;
    }

    // Fallback: adicionar +55 se não começar com um código de país
    return `+55${digits}`;
}

/**
 * Compara dois números de telefone normalizando ambos
 * Útil para buscar conversas/contatos com flexibilidade de formato
 *
 * @param phone1 - Primeiro número
 * @param phone2 - Segundo número
 * @returns true se os números são equivalentes após normalização
 */
export function arePhoneNumbersEqual(phone1: string | null, phone2: string | null): boolean {
    return normalizePhoneNumber(phone1) === normalizePhoneNumber(phone2);
}

/**
 * Extrai apenas os dígitos de um número de telefone
 *
 * @param phone - Número de telefone
 * @returns Apenas os dígitos numéricos
 */
export function getPhoneDigits(phone: string | null | undefined): string {
    if (!phone) return '';
    return phone.replace(/\D/g, '');
}
