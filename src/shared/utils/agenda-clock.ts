/** Fuso dos negocios atendidos hoje (todos no Brasil). */
export const AGENDA_TIME_ZONE = 'America/Sao_Paulo';

/**
 * "Agora" no mesmo formato em que a agenda grava horarios: o relogio de parede de
 * Brasilia expresso como UTC (15h em Brasilia vira ...T15:00:00.000Z). Compare
 * horarios de agendamento sempre com isto, nunca com new Date().
 */
export function agendaNow(now: Date = new Date()): Date {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: AGENDA_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(now);

    const get = (type: Intl.DateTimeFormatPartTypes): number =>
        Number(parts.find(part => part.type === type)?.value);

    return new Date(
        Date.UTC(
            get('year'),
            get('month') - 1,
            get('day'),
            get('hour'),
            get('minute'),
            get('second'),
            now.getMilliseconds(),
        ),
    );
}

/**
 * Inicio do dia de agenda (00:00 no relogio de parede de Brasilia expresso como
 * UTC) para a data informada. Espera uma data ja em representacao de agenda
 * (ex.: o retorno de agendaNow ou um Appointment.dateTime), nunca um instante
 * real puro (new Date()/Date.now()). Nao muta a data recebida.
 */
export function startOfAgendaDay(date: Date): Date {
    const start = new Date(date);
    start.setUTCHours(0, 0, 0, 0);
    return start;
}

/**
 * Converte um horario da agenda (relogio de parede de Brasilia expresso como UTC)
 * no instante real correspondente. Inverso de agendaNow: agendaToInstant(agendaNow(x))
 * devolve x. O offset do fuso e calculado via Intl (nunca fixo), para acompanhar
 * mudanças de horario de verao caso voltem a existir.
 */
export function agendaToInstant(agendaDate: Date): Date {
    const offsetAt = (instant: Date): number => instant.getTime() - agendaNow(instant).getTime();

    let instant = new Date(agendaDate.getTime() + offsetAt(agendaDate));
    instant = new Date(agendaDate.getTime() + offsetAt(instant));

    return instant;
}
