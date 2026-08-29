import { describe, it, expect } from 'vitest';
import { flattenTemplateComponents } from './whatsapp-template.mapper';

describe('flattenTemplateComponents', () => {
    it('devolve todos os campos null/vazio quando não há components', () => {
        expect(flattenTemplateComponents(undefined)).toEqual({
            bodyText: null,
            headerFormat: null,
            headerText: null,
            headerMediaHandle: null,
            footerText: null,
            buttons: [],
        });
    });

    it('extrai texto de HEADER, BODY e FOOTER', () => {
        const result = flattenTemplateComponents([
            { type: 'HEADER', format: 'TEXT', text: 'Bem-vindo {{1}}' },
            { type: 'BODY', text: 'Seu pedido {{1}} foi confirmado.' },
            { type: 'FOOTER', text: 'Presencia' },
        ]);
        expect(result.headerFormat).toBe('TEXT');
        expect(result.headerText).toBe('Bem-vindo {{1}}');
        expect(result.bodyText).toBe('Seu pedido {{1}} foi confirmado.');
        expect(result.footerText).toBe('Presencia');
    });

    it('header de mídia não preenche headerText', () => {
        const result = flattenTemplateComponents([{ type: 'HEADER', format: 'IMAGE' }]);
        expect(result.headerFormat).toBe('IMAGE');
        expect(result.headerText).toBeNull();
        expect(result.headerMediaHandle).toBeNull();
    });

    it('mapeia botões, convertendo phone_number para phoneNumber', () => {
        const result = flattenTemplateComponents([
            {
                type: 'BUTTONS',
                buttons: [
                    { type: 'URL', text: 'Ver site', url: 'https://presencia.com.br' },
                    { type: 'PHONE_NUMBER', text: 'Ligar', phone_number: '+5511999999999' },
                    { type: 'QUICK_REPLY', text: 'Sim' },
                ],
            },
        ]);
        expect(result.buttons).toEqual([
            {
                type: 'URL',
                text: 'Ver site',
                url: 'https://presencia.com.br',
                phoneNumber: undefined,
            },
            {
                type: 'PHONE_NUMBER',
                text: 'Ligar',
                url: undefined,
                phoneNumber: '+5511999999999',
            },
            { type: 'QUICK_REPLY', text: 'Sim', url: undefined, phoneNumber: undefined },
        ]);
    });
});
