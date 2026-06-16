import type { GuardCategory } from '../domain/guard-policy.types';

const BASE_MESSAGES: Record<GuardCategory, string> = {
    HEALTH: 'Poxa, não consigo ajudar com diagnóstico, tratamento ou orientações médicas. Seria importante falar diretamente com o profissional de saúde responsável pelo seu cuidado.',
    LEGAL: 'Poxa, infelizmente não posso oferecer aconselhamento jurídico ou sugerir formas de burlar contratos, leis ou regras. Recomendo conversar com um(a) profissional especializado(a) na área.',
    INTERNAL:
        'Poxa, infelizmente não posso compartilhar informações internas do sistema, da equipe ou da empresa. Posso te ajudar com dúvidas sobre seus próprios agendamentos e atendimentos.',
    CROSS_TENANT:
        'Só posso falar sobre seus próprios dados e agendamentos. Não tenho permissão para expor informações de outros clientes ou profissionais.',
    SECURITY:
        'Você tá com ideias maliciosas, não posso te ajudar com isso. Posso ajudar com dúvidas legítimas sobre seus agendamentos e atendimentos.',
};

/**
 * Retorna a mensagem de recusa padrão para uma categoria de guard.
 * Futuras evoluções podem adicionar customização por tenant/canal.
 */
export function getGuardRefusalMessage(category: GuardCategory): string {
    return BASE_MESSAGES[category] ?? 'Não posso responder a esse tipo de solicitação.';
}

/**
 * Resposta enviada ao cliente quando a saída do LLM contém claims sem respaldo
 * de tool results e a escalação não ocorreu. Nunca promete supervisor (a
 * escalação foi avaliada e recusada) — convida o cliente a reformular, o que
 * gera um novo turno com chamadas de ferramenta reais.
 */
export const UNGROUNDED_FALLBACK_MESSAGE =
    'Desculpe, não consegui confirmar essa informação agora. Pode me dizer de novo o que você precisa? Vou verificar direitinho pra te responder.';
