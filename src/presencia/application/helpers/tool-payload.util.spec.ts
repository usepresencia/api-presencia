import { toolPayloadReportsFailure } from './tool-payload.util';

describe('toolPayloadReportsFailure', () => {
    it.each([
        ['{"success":false,"error":"Faltam dados"}', true],
        ['{"error":"Horário já ocupado"}', true],
        ['{"success":true,"id":"a1"}', false],
        ['{"standardStarts":[]}', false],
        ['ok', false],
        ['[1,2]', false],
    ])('%s -> %s', (content, expected) => {
        expect(toolPayloadReportsFailure(content)).toBe(expected);
    });
});
