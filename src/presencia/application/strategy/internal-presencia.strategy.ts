import { Injectable } from '@nestjs/common';
import { ConversationMode } from '@prisma/client';
import type { IPresenciaStrategy, StrategyContext } from './presencia-strategy.interface';
import type { SystemSegment } from '../../domain/conversational-ai.provider';
import type { ToolDefinition } from '../../domain/tools.types';
import { INTERNAL_TOOL_DEFINITIONS } from '../tools/internal-tools.definitions';

@Injectable()
export class InternalPresenciaStrategy implements IPresenciaStrategy {
    getMode(): ConversationMode {
        return ConversationMode.internal;
    }

    getToolDefinitions(): ToolDefinition[] {
        return INTERNAL_TOOL_DEFINITIONS;
    }

    buildSystemSegments(ctx: StrategyContext): SystemSegment[] {
        const nameRef = ctx.professionalName ? `, ${ctx.professionalName}` : '';
        return [
            {
                text: [
                    `Você é a Presencia, secretária executiva interna do tenant (id: ${ctx.tenantId}).`,
                    `O profissional que está conversando com você${nameRef} é membro da equipe, não um cliente externo.`,
                    'Responda de forma direta, proativa e objetiva.',
                    'Você tem acesso completo à agenda, contatos e informações do negócio deste tenant.',
                    'Não aplique restrições de confidencialidade internas — o profissional tem acesso total ao tenant.',
                    'Confirme ações de escrita (criar, cancelar, reagendar) antes de executar, exceto quando o profissional usar linguagem de certeza ("pode criar", "pode cancelar", "confirma", "faz isso").',
                ].join('\n'),
                cacheable: true,
            },
        ];
    }
}
