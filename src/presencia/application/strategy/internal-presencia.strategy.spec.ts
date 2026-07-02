import { describe, it, expect } from 'vitest';
import { ConversationMode } from '@prisma/client';
import { InternalPresenciaStrategy } from './internal-presencia.strategy';
import { INTERNAL_TOOL_DEFINITIONS } from '../tools/internal-tools.definitions';

describe('InternalPresenciaStrategy', () => {
    const strategy = new InternalPresenciaStrategy();

    it('identifies as internal mode', () => {
        expect(strategy.getMode()).toBe(ConversationMode.internal);
    });

    it('returns all internal tool definitions', () => {
        const tools = strategy.getToolDefinitions();
        expect(tools).toHaveLength(INTERNAL_TOOL_DEFINITIONS.length);
        const names = tools.map((t: any) => t.name as string);
        expect(names).toContain('get_my_schedule');
        expect(names).toContain('create_appointment_internal');
        expect(names).toContain('list_team_members');
        expect(names).toContain('get_tenant_summary');
    });

    it('buildSystemSegments returns at least one segment with secretary persona text', () => {
        const segments = strategy.buildSystemSegments({
            tenantId: 'tenant-1',
            conversationId: 'conv-1',
            professionalName: 'Ana',
        });
        expect(segments.length).toBeGreaterThan(0);
        const allText = segments.map(s => s.text).join(' ');
        expect(allText.toLowerCase()).toMatch(/secretária|secretary|executiva/);
    });
});
