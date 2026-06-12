import { PRESENCIA_TOOL_DEFINITIONS } from './tools.definitions';

describe('PRESENCIA_TOOL_DEFINITIONS', () => {
    it('anuncia get_contact_appointment_history (referenciada pelo prompt de greeting)', () => {
        const names = PRESENCIA_TOOL_DEFINITIONS.map(t => t.name);
        expect(names).toContain('get_contact_appointment_history');
    });
});
