import type { RawHealthStatus } from '../../domain/whatsapp-health.types';

/**
 * Payload real observado em produção (2026-07-05, tenant sandbox-tenant):
 * número exclusivo pendente de register (141000) + bloqueios de conta do cliente.
 */
export const blockedExclusiveHealthFixture: RawHealthStatus = {
    can_send_message: 'BLOCKED',
    entities: [
        {
            entity_type: 'PHONE_NUMBER',
            id: '123456789012345',
            can_send_message: 'BLOCKED',
            errors: [
                {
                    error_code: 141000,
                    error_description:
                        'The phone number is not linked to your WhatsApp account. Register and finish the OTP authentication.',
                    possible_solution: 'Register the phone number and finish OTP authentication.',
                },
            ],
            additional_info: ['The display name is not yet approved.'],
        },
        {
            entity_type: 'WABA',
            id: '223456789012345',
            can_send_message: 'BLOCKED',
            errors: [
                {
                    error_code: 141006,
                    error_description:
                        'There is an error with the payment method. This will block business initiated conversations.',
                    possible_solution: 'Update the payment method in the billing settings.',
                },
            ],
        },
        {
            entity_type: 'BUSINESS',
            id: '323456789012345',
            can_send_message: 'LIMITED',
            errors: [
                {
                    error_code: 141010,
                    error_description: 'Business has not passed business verification.',
                    possible_solution: 'Complete business verification in Business Manager.',
                },
            ],
        },
        {
            entity_type: 'APP',
            id: '423456789012345',
            can_send_message: 'AVAILABLE',
        },
    ],
};

/** Número saudável: tudo AVAILABLE, sem erros. */
export const healthyHealthFixture: RawHealthStatus = {
    can_send_message: 'AVAILABLE',
    entities: [
        { entity_type: 'PHONE_NUMBER', id: '1', can_send_message: 'AVAILABLE' },
        { entity_type: 'WABA', id: '2', can_send_message: 'AVAILABLE' },
        { entity_type: 'BUSINESS', id: '3', can_send_message: 'AVAILABLE' },
        { entity_type: 'APP', id: '4', can_send_message: 'AVAILABLE' },
    ],
};

/**
 * Coexistência: número vinculado (sem 141000) e funcional.
 * ATENÇÃO (nota do spec): fixture sintética. Validar contra um payload real de
 * número em coexistência durante a implementação e ajustar se divergir.
 */
export const coexistenceHealthFixture: RawHealthStatus = {
    can_send_message: 'LIMITED',
    entities: [
        { entity_type: 'PHONE_NUMBER', id: '1', can_send_message: 'AVAILABLE' },
        {
            entity_type: 'BUSINESS',
            id: '3',
            can_send_message: 'LIMITED',
            errors: [
                {
                    error_code: 141010,
                    error_description: 'Business has not passed business verification.',
                    possible_solution: 'Complete business verification in Business Manager.',
                },
            ],
        },
    ],
};
