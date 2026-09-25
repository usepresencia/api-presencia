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
import { AppointmentEntity } from '@/shared/model/entities/appointment.entity';
import { formatCurrencyBRL } from '@/shared/utils/currency.util';
import { agendaNow } from '@/shared/utils/agenda-clock';
import { ConversationStateManagerService } from '../../application/conversation-state-manager.service';
import { DomainEventEmitterService } from '../../application/events/domain-event-emitter.service';
import {
    addItem,
    aggregateSnapshots,
    emptyOrder,
    missingFields,
    orderTotal,
    refreshFromCatalog,
    removeItem,
    setDetails,
    slotDurationFor,
    toAppointmentItems,
    type CatalogService,
    type SessionOrder,
} from '../../domain/session-order';
import { formatAppointmentSummary, type ToolsContext } from './basics-tools.provider';

/** Offset numérico no fim do horário ("-03:00", "+0000", "+01"). */
const EXPLICIT_OFFSET = /T.*[+-]\d{2}(:?\d{2})?$/;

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
            const raw = args.dateTime.trim();
            // A agenda grava o relógio do negócio como UTC: um offset explícito
            // ("-03:00") deslocaria o horário. Sem offset, lemos como UTC para não
            // depender do fuso do servidor.
            if (EXPLICIT_OFFSET.test(raw)) {
                return JSON.stringify({
                    success: false,
                    error: 'dateTime com fuso explícito; use o horário exatamente como veio de get_available_slots',
                });
            }
            const parsed = new Date(/z$/i.test(raw) ? raw : `${raw}Z`);
            if (Number.isNaN(parsed.getTime())) {
                return JSON.stringify({
                    success: false,
                    error: 'dateTime inválido; use o horário exatamente como veio de get_available_slots',
                });
            }
            if (parsed < agendaNow()) {
                return JSON.stringify({ success: false, error: 'Horário no passado' });
            }
            dateTime = parsed.toISOString();
        }
        if (args.professionalProfileId !== undefined) {
            const error = await this.professionalError(
                args.professionalProfileId,
                current,
                context.tenantId,
            );
            if (error) return JSON.stringify({ success: false, error });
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

    /**
     * Lança a ordem como um agendamento. Tudo vem da sessão: o modelo não tem como
     * esquecer um item neste momento. Só apaga a ordem depois de gravar.
     */
    async submitOrder(context: ToolsContext): Promise<string> {
        if (!context.conversationId || !context.contactId) return this.noConversation();
        const order = await this.stateManager.getOrder(context.conversationId);
        if (!order) {
            return JSON.stringify({
                success: false,
                error: 'Nenhuma ordem aberta',
                missing: ['itens'],
            });
        }
        const missing = missingFields(order);
        if (missing.length > 0) {
            return JSON.stringify({
                success: false,
                error: 'Faltam dados para lançar a ordem',
                missing,
                order: presentOrder(order),
            });
        }

        const { order: refreshed, changes } = refreshFromCatalog(
            order,
            await this.activeCatalog(context.tenantId),
        );
        if (changes.length > 0) {
            await this.stateManager.saveOrder(context.conversationId, context.tenantId, refreshed);
            return JSON.stringify({
                success: false,
                error: 'O catálogo mudou desde que os itens entraram na ordem; avise o cliente antes de lançar',
                changes,
                order: presentOrder(refreshed),
            });
        }

        // Sem mudanças relevantes, grava a partir da ordem já atualizada pelo catálogo.
        const professionalProfileId = refreshed.professionalProfileId as string;
        const dateTime = new Date(refreshed.dateTime as string);
        if (dateTime < agendaNow()) {
            return JSON.stringify({ success: false, error: 'Horário no passado; escolha outro' });
        }
        const slotDuration = slotDurationFor(refreshed);
        const slots = await this.availabilitySlotsService.getAvailableSlots(
            context.tenantId,
            professionalProfileId,
            dateTime.toISOString().slice(0, 10),
            slotDuration != null ? { durationMinutes: slotDuration } : undefined,
        );
        if (!slots.quickFitStarts.includes(dateTime.toISOString())) {
            return this.slotTaken();
        }

        const snapshots = aggregateSnapshots(refreshed);
        const professional = await this.professionalRepo.findById(professionalProfileId, {
            includeServices: false,
        });
        const entity = AppointmentEntity.create({
            id: '',
            tenantId: context.tenantId,
            contactId: context.contactId,
            professionalProfileId,
            serviceId: snapshots.serviceId,
            dateTime,
            notes: refreshed.notes,
            addressSnapshot: refreshed.address,
            totalPrice: snapshots.totalPrice,
            serviceNameSnapshot: snapshots.serviceNameSnapshot,
            serviceDurationSnapshot: snapshots.serviceDurationSnapshot,
            servicePriceSnapshot: snapshots.servicePriceSnapshot,
            professionalNameSnapshot: professional?.displayName ?? null,
            items: toAppointmentItems(refreshed),
        });

        let id: string;
        try {
            id = await this.appointmentRepo.save(entity);
        } catch (err: unknown) {
            const code =
                err && typeof err === 'object' && 'code' in err
                    ? (err as { code: string }).code
                    : '';
            if (code === 'P2002') return this.slotTaken();
            throw err;
        }

        // O agendamento já existe: falha em evento ou na limpeza da ordem não pode
        // virar erro para a IA, senão ela tentaria agendar de novo.
        try {
            this.domainEventEmitter.emit({
                type: 'APPOINTMENT_CREATED',
                tenantId: context.tenantId,
                contactId: context.contactId,
                appointmentId: id,
                occurredAt: new Date(),
                payload: { dateTime: dateTime.toISOString() },
                source: 'PRESENCIA',
            });
            this.domainEventEmitter.emit({
                type: 'FLOW_COMPLETED',
                tenantId: context.tenantId,
                conversationId: context.conversationId,
                contactId: context.contactId,
                occurredAt: new Date(),
                payload: { flow: 'BOOKING' },
                source: 'PRESENCIA',
            });
            await this.stateManager.clearOrder(context.conversationId);
        } catch (err: unknown) {
            this.logger.error(
                `[TOOL_SUBMIT_ORDER]: Agendamento ${id} gravado, mas falhou o pós-processamento: ${
                    err instanceof Error ? err.message : String(err)
                }`,
                err instanceof Error ? err.stack : undefined,
            );
        }
        this.logger.debug(
            `[TOOL_SUBMIT_ORDER]: Appointment created: ${id} (${refreshed.items.length} itens)`,
        );

        return JSON.stringify({
            success: true,
            id,
            resumo: formatAppointmentSummary(dateTime),
            order: presentOrder(refreshed),
        });
    }

    /** V1: um profissional por ordem, e sempre do próprio tenant. */
    private async professionalError(
        professionalProfileId: string,
        order: SessionOrder,
        tenantId: string,
    ): Promise<string | null> {
        if (order.items.length > 0 && professionalProfileId !== order.professionalProfileId) {
            return 'A ordem já tem itens de outro profissional; para trocar, remova os itens ou faça um agendamento separado';
        }
        const professionals = await this.professionalRepo.findMany({ tenantId });
        if (!professionals.some(p => p.id === professionalProfileId)) {
            return 'professionalProfileId desconhecido; use o profissional do CATÁLOGO DE SERVIÇOS';
        }
        return null;
    }

    private slotTaken(): string {
        return JSON.stringify({
            success: false,
            error: 'Horário já ocupado para este profissional. Ofereça outro horário ao cliente.',
        });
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
