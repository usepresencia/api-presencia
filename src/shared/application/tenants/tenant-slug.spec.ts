import { SLUG_MAX_LENGTH, generateTenantSlug, pickUniqueSlug, slugify } from './tenant-slug';

describe('slugify', () => {
    it('tira acento, baixa a caixa e troca separadores por hífen', () => {
        expect(slugify('Clínica São José & Cia.')).toBe('clinica-sao-jose-cia');
    });

    it('nome sem letra ou número vira "cliente"', () => {
        expect(slugify('  *** ')).toBe('cliente');
    });

    it('corta em 48 caracteres sem terminar em hífen', () => {
        const slug = slugify(`${'a'.repeat(47)} bcd`);
        expect(slug.length).toBeLessThanOrEqual(SLUG_MAX_LENGTH);
        expect(slug.endsWith('-')).toBe(false);
    });
});

describe('pickUniqueSlug', () => {
    it('usa o próprio slug quando livre', () => {
        expect(pickUniqueSlug('studio', new Set())).toBe('studio');
    });

    it('acrescenta o primeiro sufixo livre', () => {
        expect(pickUniqueSlug('studio', new Set(['studio', 'studio-2']))).toBe('studio-3');
    });

    it('mantém o limite de tamanho com sufixo', () => {
        const base = 'a'.repeat(SLUG_MAX_LENGTH);
        const slug = pickUniqueSlug(base, new Set([base]));
        expect(slug).toBe(`${'a'.repeat(SLUG_MAX_LENGTH - 2)}-2`);
    });
});

describe('generateTenantSlug', () => {
    it('consulta slugs parecidos e devolve um livre', async () => {
        const db = {
            tenant: {
                findMany: vi.fn().mockResolvedValue([{ slug: 'studio-x' }, { slug: null }]),
            },
        };

        const slug = await generateTenantSlug(db as never, 'Studio X');

        expect(db.tenant.findMany).toHaveBeenCalledWith({
            where: { slug: { startsWith: 'studio-x' } },
            select: { slug: true },
        });
        expect(slug).toBe('studio-x-2');
    });
});
