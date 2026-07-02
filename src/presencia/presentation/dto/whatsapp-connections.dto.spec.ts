import { describe, it, expect } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateWhatsAppConnectionBodyDto } from './whatsapp-connections.dto';

describe('CreateWhatsAppConnectionBodyDto', () => {
    it('aceita connection_type="embedded_signup" (fluxo Embedded Signup exclusivo)', async () => {
        const dto = plainToInstance(CreateWhatsAppConnectionBodyDto, {
            code: 'meta-oauth-code',
            waba_id: 'waba-1',
            phone_number_id: 'phone-1',
            connection_type: 'embedded_signup',
        });

        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
    });

    it('continua aceitando connection_type="coex"', async () => {
        const dto = plainToInstance(CreateWhatsAppConnectionBodyDto, {
            code: 'meta-oauth-code',
            waba_id: 'waba-1',
            phone_number_id: 'phone-1',
            connection_type: 'coex',
        });

        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
    });

    it('continua aceitando connection_type="platform_exclusive"', async () => {
        const dto = plainToInstance(CreateWhatsAppConnectionBodyDto, {
            waba_id: 'waba-1',
            phone_number_id: 'phone-1',
            connection_type: 'platform_exclusive',
        });

        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
    });

    it('rejeita connection_type inválido', async () => {
        const dto = plainToInstance(CreateWhatsAppConnectionBodyDto, {
            waba_id: 'waba-1',
            phone_number_id: 'phone-1',
            connection_type: 'algo_invalido',
        });

        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        expect(errors[0].property).toBe('connection_type');
    });
});
