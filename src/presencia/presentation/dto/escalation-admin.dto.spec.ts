import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ValidationPipe } from '@nestjs/common';
import { ListEscalationsQueryDto, ResolveEscalationDto } from './escalation-admin.dto';

describe('ListEscalationsQueryDto — coerção de paginação', () => {
    it('converte page/limit de string (query param) para number', () => {
        const dto = plainToInstance(ListEscalationsQueryDto, { page: '2', limit: '50' });

        expect(dto.page).toBe(2);
        expect(dto.limit).toBe(50);
        expect(typeof dto.page).toBe('number');
        expect(typeof dto.limit).toBe('number');
    });

    it('aceita page/limit numéricos válidos', async () => {
        const dto = plainToInstance(ListEscalationsQueryDto, { page: '1', limit: '20' });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
    });

    it('rejeita valores não inteiros ou menores que 1', async () => {
        const dto = plainToInstance(ListEscalationsQueryDto, { page: '0', limit: 'abc' });
        const errors = await validate(dto);

        const failedProps = errors.map(e => e.property);
        expect(failedProps).toContain('page');
        expect(failedProps).toContain('limit');
    });
});

describe('ResolveEscalationDto — sobrevive ao ValidationPipe global (whitelist:true)', () => {
    // Mesmas opções de app.useGlobalPipes em src/main.ts. Sem decorators de
    // class-validator em pelo menos uma propriedade, o ValidationPipe com
    // whitelist:true descarta a propriedade inteira do body antes de chegar
    // no controller/service — foi exatamente esse bug que deixou
    // resolutionNotes sempre null em produção apesar dos testes de unidade
    // (que chamam o service direto, sem passar pelo pipe) passarem.
    const pipe = new ValidationPipe({ whitelist: true, transform: true });
    const metadata = { type: 'body' as const, metatype: ResolveEscalationDto };

    it('mantém notes após passar pelo ValidationPipe real (whitelist:true, transform:true)', async () => {
        const result = await pipe.transform({ notes: 'Cliente satisfeito' }, metadata);

        expect(result).toBeInstanceOf(ResolveEscalationDto);
        expect(result.notes).toBe('Cliente satisfeito');
    });

    it('aceita payload sem notes (campo opcional)', async () => {
        const result = await pipe.transform({}, metadata);

        expect(result.notes).toBeUndefined();
    });

    it('remove propriedades desconhecidas (comportamento esperado do whitelist) sem descartar notes', async () => {
        const result = await pipe.transform({ notes: 'ok', reactivatePresencia: true }, metadata);

        expect(result.notes).toBe('ok');
        expect(result).not.toHaveProperty('reactivatePresencia');
    });

    it('rejeita notes acima de 1000 caracteres', async () => {
        await expect(pipe.transform({ notes: 'a'.repeat(1001) }, metadata)).rejects.toThrow();
    });
});
