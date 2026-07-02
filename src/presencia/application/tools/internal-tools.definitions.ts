import type { ToolDefinition } from '../../domain/tools.types';

export const INTERNAL_TOOL_DEFINITIONS: ToolDefinition[] = [
    {
        name: 'get_my_schedule',
        description:
            "Returns the professional's appointments in a date range. " +
            'Defaults to today when omitted. ' +
            'Resolve natural language like "próximos 7 dias" or "esta semana" to ISO dates before calling.',
        parameters: {
            type: 'object',
            properties: {
                start_date: {
                    type: 'string',
                    description: 'ISO date YYYY-MM-DD. Defaults to today.',
                },
                end_date: {
                    type: 'string',
                    description: 'ISO date YYYY-MM-DD. Defaults to start_date.',
                },
            },
            required: [],
        },
    },
    {
        name: 'create_appointment_internal',
        description:
            'Create an appointment for a client. ' +
            'professional_profile_id defaults to the authenticated professional when omitted. ' +
            'Call list_team_members first if the user refers to a colleague by name.',
        parameters: {
            type: 'object',
            properties: {
                contact_id: { type: 'string', description: 'Client contact ID.' },
                service_id: { type: 'string', description: 'Service ID.' },
                date_time: {
                    type: 'string',
                    description: 'ISO 8601 datetime, e.g. 2026-07-01T14:30:00.',
                },
                professional_profile_id: {
                    type: 'string',
                    description: 'Professional who provides the service. Omit for self.',
                },
                notes: { type: 'string' },
            },
            required: ['contact_id', 'service_id', 'date_time'],
        },
    },
    {
        name: 'reschedule_appointment',
        description:
            'Reschedule an appointment. Only pending or confirmed appointments can be rescheduled.',
        parameters: {
            type: 'object',
            properties: {
                appointment_id: { type: 'string' },
                date_time: { type: 'string', description: 'New ISO 8601 datetime.' },
            },
            required: ['appointment_id', 'date_time'],
        },
    },
    {
        name: 'cancel_appointment',
        description:
            'Cancel an appointment. Only pending or confirmed appointments can be cancelled.',
        parameters: {
            type: 'object',
            properties: {
                appointment_id: { type: 'string' },
                cancellation_reason: { type: 'string' },
            },
            required: ['appointment_id'],
        },
    },
    {
        name: 'search_contacts',
        description: 'Search client contacts by name or phone number.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Name or phone number fragment.' },
            },
            required: ['query'],
        },
    },
    {
        name: 'get_contact_next_appointment',
        description: 'Returns the next upcoming appointment for a specific contact.',
        parameters: {
            type: 'object',
            properties: {
                contact_id: { type: 'string' },
            },
            required: ['contact_id'],
        },
    },
    {
        name: 'get_contact_history',
        description: 'Returns past appointments for a specific contact.',
        parameters: {
            type: 'object',
            properties: {
                contact_id: { type: 'string' },
                limit: { type: 'number', description: 'Max appointments to return. Default 10.' },
            },
            required: ['contact_id'],
        },
    },
    {
        name: 'list_team_members',
        description:
            'Lists all professionals in the tenant with their IDs and names. ' +
            'Use before create_appointment_internal when the user refers to a colleague by name.',
        parameters: { type: 'object', properties: {}, required: [] },
    },
    {
        name: 'get_tenant_summary',
        description:
            "Returns today's appointment totals for the tenant: total, confirmed, pending, cancelled.",
        parameters: { type: 'object', properties: {}, required: [] },
    },
    {
        name: 'check_emails_for_meetings',
        description:
            'Verifica e-mails do profissional em busca de calls agendadas com link de reunião. ' +
            'Use when the professional asks to check emails for meetings, calls, or specific senders. ' +
            'from_filter accepts domain (@biopark), name (João Silva), or company name (Biopark).',
        parameters: {
            type: 'object',
            properties: {
                date_range: {
                    type: 'string',
                    enum: ['today', 'this_week', 'next_7_days'],
                    description: 'Período de busca. Padrão: today.',
                },
                from_filter: {
                    type: 'string',
                    description:
                        'Filtro de remetente: domínio (@biopark), nome (João Silva) ou empresa (Biopark). ' +
                        'Texto livre comparado contra sender name e e-mail address.',
                },
            },
            required: [],
        },
    },
];
