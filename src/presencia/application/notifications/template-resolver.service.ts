import { Injectable } from '@nestjs/common';

export interface TemplateContext {
    contactName: string;
    serviceName?: string;
    professionalName?: string;
    date?: string;
    time?: string;
    triggerType: string;
}

const DEFAULT_TEMPLATES: Record<string, string> = {
    REMINDER_24H:
        'Oi {{contactName}}! Lembrando do seu {{serviceName}} amanhã às {{time}}. Te esperamos! 😊',
    REMINDER_2H: 'Oi {{contactName}}! Seu {{serviceName}} é daqui a 2 horas, às {{time}}. Até já!',
    ACTIVE_CONFIRMATION:
        'Oi {{contactName}}! Confirmando seu {{serviceName}} para {{date}} às {{time}}. Pode confirmar? Responde "sim" ou "não".',
    POST_VISIT_FEEDBACK:
        'Oi {{contactName}}! Como foi seu {{serviceName}} hoje? Pode avaliar de 1 a 5? (1 = ruim, 5 = excelente)',
    REENGAGE_30D:
        'Oi {{contactName}}! Faz um tempinho que não nos vemos. Quer agendar um horário? 😊',
    FILL_GAP_OFFER:
        'Oi {{contactName}}! Temos um horário disponível {{date}} às {{time}}. Interesse?',
    RECURRENCE_SUGGEST:
        'Oi {{contactName}}! Pelo seu histórico, está na hora de agendar novamente. Quer que eu sugira?',
    WELCOME_SEQUENCE:
        'Oi {{contactName}}! Bem-vindo! Sou o assistente virtual. Como posso te ajudar?',
};

@Injectable()
export class TemplateResolverService {
    resolve(context: TemplateContext): string {
        const template = DEFAULT_TEMPLATES[context.triggerType];
        if (!template) {
            return `Oi ${context.contactName}!`;
        }

        return template
            .replace(/\{\{contactName\}\}/g, context.contactName)
            .replace(/\{\{serviceName\}\}/g, context.serviceName ?? 'agendamento')
            .replace(/\{\{professionalName\}\}/g, context.professionalName ?? '')
            .replace(/\{\{date\}\}/g, context.date ?? '')
            .replace(/\{\{time\}\}/g, context.time ?? '');
    }
}
