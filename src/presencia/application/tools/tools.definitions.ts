import type { ToolDefinition } from '../../domain/tools.types';

export const PRESENCIA_TOOL_DEFINITIONS: ToolDefinition[] = [
    {
        name: 'list_services',
        description:
            'List all active services offered by the tenant with name, id, duration, price, description and professionalProfileId. The same ids are already in the CATÁLOGO DE SERVIÇOS section of the system prompt; call this only when you need the description or the catalog looks outdated.',
        parameters: {
            type: 'object',
            properties: {
                tenantId: { type: 'string', description: 'Tenant id' },
            },
            required: ['tenantId'],
        },
    },
    {
        name: 'get_professional_profile',
        description:
            'Get a professional profile for scheduling decisions. Returns displayName and flags indicating if the professional attends at home and/or in person.',
        parameters: {
            type: 'object',
            properties: {
                tenantId: { type: 'string', description: 'Tenant id' },
                professionalProfileId: {
                    type: 'string',
                    description: 'Professional profile id, from list_services',
                },
            },
            required: ['tenantId', 'professionalProfileId'],
        },
    },
    {
        name: 'get_available_slots',
        description:
            'Get available time slots for a professional on a given date. Returns standardStarts and quickFitStarts (ISO datetime arrays).',
        parameters: {
            type: 'object',
            properties: {
                tenantId: { type: 'string', description: 'Tenant id' },
                professionalProfileId: {
                    type: 'string',
                    description: 'Professional profile id, from list_services',
                },
                date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
                serviceId: {
                    type: 'string',
                    description: 'Optional service id to use service duration for slot calculation',
                },
            },
            required: ['tenantId', 'professionalProfileId', 'date'],
        },
    },
    {
        name: 'list_appointments',
        description: 'List appointments for the tenant, optionally filtered by contact.',
        parameters: {
            type: 'object',
            properties: {
                tenantId: { type: 'string', description: 'Tenant id' },
                contactId: { type: 'string', description: 'Optional contact id to filter' },
            },
        },
    },
    {
        name: 'add_order_item',
        description:
            'Adiciona um serviço à ordem de serviço desta conversa. Use uma chamada por serviço que o cliente pedir; pedir o mesmo serviço de novo soma a quantidade. Devolve a ordem completa.',
        parameters: {
            type: 'object',
            properties: {
                serviceId: { type: 'string', description: 'serviceId do CATÁLOGO DE SERVIÇOS' },
                quantity: { type: 'number', description: 'Quantidade, padrão 1' },
            },
            required: ['serviceId'],
        },
    },
    {
        name: 'remove_order_item',
        description:
            'Remove um serviço da ordem de serviço desta conversa. Devolve a ordem completa.',
        parameters: {
            type: 'object',
            properties: {
                serviceId: { type: 'string', description: 'serviceId do item a remover' },
            },
            required: ['serviceId'],
        },
    },
    {
        name: 'set_order_details',
        description:
            'Define horário, endereço, observações ou profissional da ordem de serviço. Envie só os campos que mudaram. Devolve a ordem completa.',
        parameters: {
            type: 'object',
            properties: {
                dateTime: {
                    type: 'string',
                    description: 'Horário escolhido, ISO, vindo de get_available_slots',
                },
                address: {
                    type: 'string',
                    description: 'Endereço, quando o serviço precisar (ex.: coleta)',
                },
                notes: { type: 'string' },
                professionalProfileId: { type: 'string' },
            },
        },
    },
    {
        name: 'submit_order',
        description:
            'Lança a ordem de serviço desta conversa como agendamento. Chame só depois de recapitular a ordem inteira ao cliente e ele confirmar. Não recebe argumentos: usa os itens, o horário e o endereço já gravados na ordem.',
        parameters: { type: 'object', properties: {} },
    },
    {
        name: 'create_appointment',
        description: 'Create a new appointment. Returns the created appointment id.',
        parameters: {
            type: 'object',
            properties: {
                tenantId: { type: 'string' },
                contactId: { type: 'string' },
                professionalProfileId: { type: 'string' },
                serviceId: { type: 'string' },
                dateTime: { type: 'string', description: 'ISO datetime' },
                notes: { type: 'string' },
            },
            required: ['tenantId', 'contactId', 'professionalProfileId', 'dateTime'],
        },
    },
    {
        name: 'confirm_appointment',
        description: 'Confirm an appointment. Only pending appointments can be confirmed.',
        parameters: {
            type: 'object',
            properties: {
                appointmentId: { type: 'string' },
            },
            required: ['appointmentId'],
        },
    },
    {
        name: 'cancel_appointment',
        description: 'Cancel an existing appointment. Only pending or confirmed can be cancelled.',
        parameters: {
            type: 'object',
            properties: {
                appointmentId: { type: 'string' },
                cancellationReason: { type: 'string' },
            },
            required: ['appointmentId'],
        },
    },
    {
        name: 'reschedule_appointment',
        description:
            'Reschedule an appointment to a new date and time. Only pending or confirmed can be rescheduled.',
        parameters: {
            type: 'object',
            properties: {
                appointmentId: { type: 'string' },
                dateTime: { type: 'string', description: 'New ISO datetime' },
            },
            required: ['appointmentId', 'dateTime'],
        },
    },
    {
        name: 'get_next_appointment',
        description: 'Get the next upcoming appointment for a contact.',
        parameters: {
            type: 'object',
            properties: {
                contactId: { type: 'string', description: 'Contact id' },
            },
            required: ['contactId'],
        },
    },
    {
        name: 'submit_review',
        description: 'Submit a review for a completed appointment. Rating 1-5, optional comment.',
        parameters: {
            type: 'object',
            properties: {
                appointmentId: { type: 'string', description: 'The appointment id to review' },
                contactId: { type: 'string', description: 'The contact id submitting the review' },
                rating: { type: 'number', description: 'Rating from 1 (bad) to 5 (excellent)' },
                comment: { type: 'string', description: 'Optional text comment' },
            },
            required: ['appointmentId', 'contactId', 'rating'],
        },
    },
    {
        name: 'update_contact_name',
        description:
            'Update the contact name when the client tells their name. Use this to save the confirmed name.',
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: 'Client name as provided by them' },
            },
            required: ['name'],
        },
    },
    {
        name: 'reply_to_message',
        description:
            'Responde citando uma mensagem específica da lista de contexto (do cliente ou uma mensagem sua/da Presencia) quando o cliente mandou 2+ perguntas/assuntos diferentes em sequência. Use uma chamada por pergunta distinta que você for responder separadamente. Não use para uma conversa fluida de 1 assunto só.',
        parameters: {
            type: 'object',
            properties: {
                messageIndex: {
                    type: 'number',
                    description:
                        'O número [N] da mensagem na lista mostrada no contexto (pode ser do cliente ou sua/da Presencia)',
                },
                content: {
                    type: 'string',
                    description: 'O texto da resposta pra essa mensagem específica',
                },
            },
            required: ['messageIndex', 'content'],
        },
    },
];
