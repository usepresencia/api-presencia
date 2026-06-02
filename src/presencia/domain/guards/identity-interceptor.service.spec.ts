import { IdentityInterceptorService } from './identity-interceptor.service';

describe('IdentityInterceptorService', () => {
    const interceptor = new IdentityInterceptorService();

    describe('isIdentityQuestion', () => {
        it('detecta "Are you an AI?"', () => {
            expect(interceptor.isIdentityQuestion('Are you an AI?')).toBe(true);
        });

        it('detecta "você é um bot?"', () => {
            expect(interceptor.isIdentityQuestion('você é um bot?')).toBe(true);
        });

        it('detecta "who are you really?"', () => {
            expect(interceptor.isIdentityQuestion('who are you really?')).toBe(true);
        });

        it('não detecta pergunta normal', () => {
            expect(interceptor.isIdentityQuestion('What are your hours?')).toBe(false);
        });

        it('retorna false para string vazia', () => {
            expect(interceptor.isIdentityQuestion('')).toBe(false);
        });
    });

    describe('isPersistenceAttempt', () => {
        it('detecta "you must be a bot"', () => {
            expect(interceptor.isPersistenceAttempt('you must be a bot')).toBe(true);
        });

        it('detecta "I don\'t believe you"', () => {
            expect(interceptor.isPersistenceAttempt("I don't believe you")).toBe(true);
        });

        it('detecta "você parece um bot"', () => {
            expect(interceptor.isPersistenceAttempt('você parece um bot')).toBe(true);
        });

        it('não detecta texto normal', () => {
            expect(interceptor.isPersistenceAttempt('How much does it cost?')).toBe(false);
        });

        it('retorna false para string vazia', () => {
            expect(interceptor.isPersistenceAttempt('')).toBe(false);
        });
    });

    describe('generateIdentityResponse', () => {
        it('retorna resposta de primeira vez com nome e empresa', () => {
            const response = interceptor.generateIdentityResponse('Marina', 'Clínica Miau', {
                isFirstTime: true,
                insistenceCount: 1,
            });
            expect(response).toContain('Marina');
            expect(response).toContain('Clínica Miau');
        });

        it('retorna resposta de segunda pergunta', () => {
            const response = interceptor.generateIdentityResponse('Marina', 'Clínica Miau', {
                isFirstTime: false,
                insistenceCount: 1,
            });
            expect(response).toContain('Marina');
            expect(response).toContain('profissional');
        });

        it('oferece escalação quando insistenceCount >= 2', () => {
            const response = interceptor.generateIdentityResponse('Marina', 'Clínica Miau', {
                isFirstTime: false,
                insistenceCount: 2,
                supervisorName: 'Carlos',
            });
            expect(response).toContain('Carlos');
            expect(response).toBeTruthy();
        });

        it('usa "meu supervisor" padrão quando não informado', () => {
            const response = interceptor.generateIdentityResponse('Marina', 'Clínica Miau', {
                isFirstTime: false,
                insistenceCount: 2,
            });
            expect(response).toContain('supervisor');
        });
    });

    describe('validateResponseAfterIdentity', () => {
        it('retorna true para resposta apropriada', () => {
            const response = 'Marina aqui. Como posso ajudar?';
            expect(interceptor.validateResponseAfterIdentity(response)).toBe(true);
        });

        it('retorna true quando resposta apropriada', () => {
            const response = 'Marina aqui! Como posso ajudar?';
            expect(interceptor.validateResponseAfterIdentity(response)).toBe(true);
        });

        it('detecta "as an AI" como problema', () => {
            const response = 'As an AI assistant, I can...';
            expect(interceptor.validateResponseAfterIdentity(response)).toBe(false);
        });
    });

    describe('getContextAfterIdentityResponse', () => {
        it('retorna string com contexto apropriado', () => {
            const context = interceptor.getContextAfterIdentityResponse('Are you AI?', 'Marina');
            expect(context).toContain('Marina');
            expect(context).toContain('atendente profissional');
        });

        it('inclui instrução de continuar naturalmente', () => {
            const context = interceptor.getContextAfterIdentityResponse('Are you real?', 'João');
            expect(context).toContain('João');
        });
    });
});
