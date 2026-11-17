import { hasKontalAccess } from './kontal-access';

describe('hasKontalAccess', () => {
    it('é verdadeiro quando a claim kontalMemberships tem ao menos uma empresa', () => {
        expect(hasKontalAccess({ kontalMemberships: [{ companyId: 'c1', role: 'OWNER' }] })).toBe(
            true,
        );
    });

    it('é falso sem a claim, com a lista vazia ou com outro formato', () => {
        expect(hasKontalAccess({})).toBe(false);
        expect(hasKontalAccess({ kontalMemberships: [] })).toBe(false);
        expect(hasKontalAccess({ kontalMemberships: 'c1' })).toBe(false);
    });
});
