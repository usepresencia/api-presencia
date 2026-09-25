import { Inject, Injectable, Logger } from '@nestjs/common';
import type { IServiceRepository } from '@/shared/model/repositories/service.repository.interface';
import type { IProfessionalRepository } from '@/shared/model/repositories/professional.repository.interface';
import type { IAppointmentRepository } from '@/shared/model/repositories/appointment.repository.interface';
import {
    APPOINTMENT_REPOSITORY,
    PROFESSIONAL_REPOSITORY,
    SERVICE_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { AvailabilitySlotsService } from '@/shared/application/availability/availability-slots.service';
import { formatCurrencyBRL } from '@/shared/utils/currency.util';
import { ConversationStateManagerService } from '../../application/conversation-state-manager.service';
import { DomainEventEmitterService } from '../../application/events/domain-event-emitter.service';
import {
    addItem,
    emptyOrder,
    missingFields,
    orderTotal,
    removeItem,
    setDetails,
    type CatalogService,
    type SessionOrder,
} from '../../domain/session-order';
import type { ToolsContext } from './basics-tools.provider';

/** Ordem no formato devolvido à IA: valores já formatados, sem campos técnicos além do serviceId. */
export function presentOrder(order: SessionOrder) {
    return {
        itens: order.items.map(i => ({
            serviceId: i.serviceId,
            nome: i.name,
            quantidade: i.quantity,
            preco: formatCurrencyBRL(i.price),
            ocupaAgenda: i.occupiesSchedule,
        })),
        total: formatCurrencyBRL(orderTotal(order)),
        horario: order.dateTime,
        endereco: order.address,
        observacoes: order.notes,
        falta: missingFields(order),
    };
}

/**
 * Tools da ordem de serviço (ver session-order.ts). A ordem é a memória de trabalho
 * da IA para pedidos com vários serviços; só vira agendamento no submit_order.
 */
@Injectable()
export class OrderToolsProvider {
    private readonly logger = new Logger(OrderToolsProvider.name);

    constructor(
        @Inject(SERVICE_REPOSITORY)
        private readonly serviceRepo: IServiceRepository,
        @Inject(PROFESSIONAL_REPOSITORY)
        private readonly professionalRepo: IProfessionalRepository,
        @Inject(APPOINTMENT_REPOSITORY)
        private readonly appointmentRepo: IAppointmentRepository,
        private readonly availabilitySlotsService: AvailabilitySlotsService,
        private readonly stateManager: ConversationStateManagerService,
        private readonly domainEventEmitter: DomainEventEmitterService,
    ) {}

    async addOrderItem(
        args: { serviceId: string; quantity?: number },
        context: ToolsContext,
    ): Promise<string> {
        if (!context.conversationId) return this.noConversation();
        const catalog = await this.activeCatalog(context.tenantId);
        const service = catalog.find(s => s.id === args.serviceId);
        if (!service) {
            return JSON.stringify({
                success: false,
                error: 'Serviço não encontrado no catálogo ativo; use um serviceId do CATÁLOGO DE SERVIÇOS',
            });
        }
        const current = (await this.stateManager.getOrder(context.conversationId)) ?? emptyOrder();
        const result = addItem(current, service, args.quantity ?? 1);
        if ('error' in result) {
            return JSON.stringify({
                success: false,
                error: result.error,
                order: presentOrder(current),
            });
        }
        await this.stateManager.saveOrder(context.conversationId, context.tenantId, result.order);
        return JSON.stringify({ success: true, order: presentOrder(result.order) });
    }

    async removeOrderItem(args: { serviceId: string }, context: ToolsContext): Promise<string> {
        if (!context.conversationId) return this.noConversation();
        const current = (await this.stateManager.getOrder(context.conversationId)) ?? emptyOrder();
        const order = removeItem(current, args.serviceId);
        await this.stateManager.saveOrder(context.conversationId, context.tenantId, order);
        return JSON.stringify({ success: true, order: presentOrder(order) });
    }

    async setOrderDetails(
        args: {
            dateTime?: string;
            address?: string;
            notes?: string;
            professionalProfileId?: string;
        },
        context: ToolsContext,
    ): Promise<string> {
        if (!context.conversationId) return this.noConversation();
        const current = (await this.stateManager.getOrder(context.conversationId)) ?? emptyOrder();
        let dateTime: string | undefined;
        if (args.dateTime !== undefined) {
            const parsed = new Date(args.dateTime);
            if (Number.isNaN(parsed.getTime())) {
                return JSON.stringify({ success: false, error: 'dateTime inválido; use ISO' });
            }
            if (parsed < new Date()) {
                return JSON.stringify({ success: false, error: 'Horário no passado' });
            }
            dateTime = parsed.toISOString();
        }
        const order = setDetails(current, {
            dateTime,
            address: args.address,
            notes: args.notes,
            professionalProfileId: args.professionalProfileId,
        });
        await this.stateManager.saveOrder(context.conversationId, context.tenantId, order);
        return JSON.stringify({ success: true, order: presentOrder(order) });
    }

    private async activeCatalog(tenantId: string): Promise<CatalogService[]> {
        const services = await this.serviceRepo.findManyByTenantId(tenantId);
        return services.map(s => ({
            id: s.id,
            name: s.name,
            price: s.getPriceValue(),
            durationMinutes: s.durationMinutes,
            occupiesSchedule: s.occupiesSchedule,
            professionalProfileId: s.professionalProfileId,
        }));
    }

    private noConversation(): string {
        return JSON.stringify({
            success: false,
            error: 'Ordem de serviço indisponível fora de uma conversa',
        });
    }
}
