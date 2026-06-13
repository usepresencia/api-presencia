import { PRESENCIA_TOOL_DEFINITIONS } from './tools.definitions';

describe('PRESENCIA_TOOL_DEFINITIONS', () => {
    it('anuncia get_contact_appointment_history (referenciada pelo prompt de greeting)', () => {
        const names = PRESENCIA_TOOL_DEFINITIONS.map(t => t.name);
        expect(names).toContain('get_contact_appointment_history');
    });

    describe('get_contact_appointment_history', () => {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        const def = PRESENCIA_TOOL_DEFINITIONS.find(
            t => t.name === 'get_contact_appointment_history',
        ) as (typeof PRESENCIA_TOOL_DEFINITIONS)[number];

        it('exists in definitions', () => {
            expect(def).toBeDefined();
        });

        it('does NOT list contactId as required (parameter is optional via context fallback)', () => {
            const required: string[] = def.parameters?.required ?? [];
            expect(required).not.toContain('contactId');
        });

        it('contactId description tells the LLM to omit for current contact', () => {
            const contactIdProp = def.parameters?.properties?.contactId as
                | { description?: string }
                | undefined;
            expect(contactIdProp?.description).toBe(
                'Contact id. Omita para usar o cliente atual da conversa.',
            );
        });
    });
});
