import { describe, it, expect } from 'vitest';
import {
    mapMessagingUsageTrend,
    mapQualityRatingTrend,
    mapWhatsAppHealth,
} from './whatsapp-health.mapper';
import {
    blockedExclusiveHealthFixture,
    healthyHealthFixture,
    coexistenceHealthFixture,
} from './__fixtures__/whatsapp-health.fixtures';

describe('mapWhatsAppHealth', () => {
    describe('payload BLOCKED real (exclusivo pendente)', () => {
        const health = mapWhatsAppHealth(blockedExclusiveHealthFixture);

        it('detecta needsRegister pelo code 141000', () => {
            expect(health.needsRegister).toBe(true);
        });

        it('deriva mode cloud_api', () => {
            expect(health.mode).toBe('cloud_api');
        });

        it('não pode receber nem enviar', () => {
            expect(health.canReceive).toBe(false);
            expect(health.canSendBusinessInitiated).toBe(false);
        });

        it('extrai todos os blockers com entity, message e solution da Meta', () => {
            const codes = health.blockers.map(b => b.code).sort();
            expect(codes).toEqual([0, 141000, 141006, 141010]);
            const paymentBlocker = health.blockers.find(b => b.code === 141006);
            expect(paymentBlocker?.entity).toBe('WABA');
            expect(paymentBlocker?.message).toContain('payment method');
            expect(paymentBlocker?.solution).toContain('billing');
            expect(paymentBlocker?.actionUrl).toMatch(/^https:\/\//);
        });

        it('inclui additional_info (display name) como blocker informativo', () => {
            const info = health.blockers.find(b => b.code === 0);
            expect(info?.entity).toBe('PHONE_NUMBER');
            expect(info?.message).toContain('display name');
        });

        it('sobrescreve message/solution do blocker 141000 com copy pt-BR acionável', () => {
            const registerBlocker = health.blockers.find(b => b.code === 141000);
            expect(registerBlocker?.message).toBe(
                'O número ainda não está registrado na Cloud API do WhatsApp.',
            );
            expect(registerBlocker?.solution).toBe(
                'Reconecte o número no Presencia para concluir o registro automaticamente.',
            );
            expect(registerBlocker?.actionUrl).toMatch(/^https:\/\//);
        });
    });

    describe('payload limpo (connected)', () => {
        const health = mapWhatsAppHealth(healthyHealthFixture);

        it('sem blockers, funcional, sem register', () => {
            expect(health.blockers).toEqual([]);
            expect(health.needsRegister).toBe(false);
            expect(health.canReceive).toBe(true);
            expect(health.canSendBusinessInitiated).toBe(true);
            expect(health.mode).toBe('coexistence');
        });
    });

    describe('payload de coexistência (sem 141000, funcional)', () => {
        const health = mapWhatsAppHealth(coexistenceHealthFixture);

        it('não pede register e detecta coexistence', () => {
            expect(health.needsRegister).toBe(false);
            expect(health.mode).toBe('coexistence');
            expect(health.canReceive).toBe(true);
            expect(health.canSendBusinessInitiated).toBe(true);
        });
    });

    describe('health indisponível (null)', () => {
        it('devolve estado conservador sem blockers', () => {
            const health = mapWhatsAppHealth(null);
            expect(health).toEqual({
                canReceive: false,
                canSendBusinessInitiated: false,
                mode: 'unknown',
                needsRegister: false,
                blockers: [],
            });
        });
    });
});

describe('mapQualityRatingTrend', () => {
    it('retorna null sem snapshot anterior', () => {
        expect(mapQualityRatingTrend('GREEN', null)).toBeNull();
    });

    it('retorna up quando a qualidade melhorou', () => {
        expect(mapQualityRatingTrend('GREEN', 'YELLOW')).toBe('up');
    });

    it('retorna down quando a qualidade piorou', () => {
        expect(mapQualityRatingTrend('YELLOW', 'GREEN')).toBe('down');
    });

    it('retorna stable quando não mudou', () => {
        expect(mapQualityRatingTrend('GREEN', 'GREEN')).toBe('stable');
    });

    it('retorna null se algum dos dois lados não é um rating reconhecido', () => {
        expect(mapQualityRatingTrend('GREEN', 'UNKNOWN')).toBeNull();
        expect(mapQualityRatingTrend(null, 'GREEN')).toBeNull();
    });
});

describe('mapMessagingUsageTrend', () => {
    it('retorna null sem snapshot anterior', () => {
        expect(mapMessagingUsageTrend(50, null)).toBeNull();
    });

    it('retorna null quando o uso anterior era zero (divisão por zero)', () => {
        expect(mapMessagingUsageTrend(10, 0)).toBeNull();
    });

    it('calcula a variação percentual arredondada', () => {
        expect(mapMessagingUsageTrend(47, 40)).toBe(18);
        expect(mapMessagingUsageTrend(20, 40)).toBe(-50);
    });
});
