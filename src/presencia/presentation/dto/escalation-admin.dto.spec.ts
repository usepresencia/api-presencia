import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListEscalationsQueryDto } from './escalation-admin.dto';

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
