import { describe, it, expect } from 'vitest';
import 'reflect-metadata';
import { ChatController } from './chat.controller';
import { ProfessionalGuard } from '@/shared/infrastructure/auth/professional.guard';

function getMethodGuards(methodName: keyof ChatController): unknown[] {
    return Reflect.getMetadata('__guards__', ChatController.prototype[methodName]) ?? [];
}

describe('ChatController — guards de internal/phones', () => {
    it('listAuthorizedPhones (GET internal/phones) aplica ProfessionalGuard', () => {
        const guards = getMethodGuards('listAuthorizedPhones');
        expect(guards).toContain(ProfessionalGuard);
    });

    it('setAuthorizedPhone (PATCH internal/phones/:id) aplica ProfessionalGuard', () => {
        const guards = getMethodGuards('setAuthorizedPhone');
        expect(guards).toContain(ProfessionalGuard);
    });
});
