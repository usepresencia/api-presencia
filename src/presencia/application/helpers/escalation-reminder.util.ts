/**
 * Lógica pura de lembrete de escalação: quando reenviar um aviso ao
 * cliente enquanto a Presencia está desabilitada por escalação, sem
 * repetir a cada mensagem (spam) nem ficar em silêncio total.
 */

export const ESCALATION_REMINDER_COOLDOWN_MS = 30 * 60 * 1000;

/**
 * Decide se um novo lembrete deve ser enviado. Usa lastReminderAt se
 * disponível (já mandou pelo menos um lembrete); senão cai pra
 * escalatedAt (momento da escalação, ainda não mandou nenhum
 * lembrete). Sem nenhuma referência válida, ou com timestamp
 * inválido, assume true (defensivo: prefere mandar de mais a ficar
 * em silêncio por erro de estado).
 */
export function shouldSendEscalationReminder(
    lastReminderAt: string | undefined,
    escalatedAt: string | undefined,
    now: Date = new Date(),
): boolean {
    const reference = lastReminderAt ?? escalatedAt;
    if (!reference) return true;

    const referenceMs = new Date(reference).getTime();
    if (Number.isNaN(referenceMs)) return true;

    return now.getTime() - referenceMs >= ESCALATION_REMINDER_COOLDOWN_MS;
}

const ESCALATION_REMINDER_MESSAGES = [
    'Ainda to aguardando meu supervisor, só um momento!',
    'Meu supervisor já foi avisado, deve te responder em breve!',
    'Segue comigo que já chamei ajuda, só um instante!',
];

/**
 * Escolhe uma variação de lembrete. seed determina o índice
 * (Date.now() por padrão, pra variar entre chamadas reais sem
 * repetir sempre a mesma frase).
 */
export function pickEscalationReminderMessage(seed: number = Date.now()): string {
    const index =
        ((seed % ESCALATION_REMINDER_MESSAGES.length) + ESCALATION_REMINDER_MESSAGES.length) %
        ESCALATION_REMINDER_MESSAGES.length;
    return ESCALATION_REMINDER_MESSAGES[index];
}
