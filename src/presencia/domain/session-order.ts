import type { AppointmentItemSnapshot } from '@/shared/model/entities/appointment.entity';
import { formatCurrencyBRL } from '@/shared/utils/currency.util';

/**
 * Ordem de serviço montada pela IA ao longo da conversa. Fica em
 * ConversationState.pendingData.order para sobreviver a escalações e retomadas:
 * sem ela, o pedido só existia no texto do histórico e se perdia nos resumos.
 */
export interface SessionOrderItem {
    serviceId: string;
    name: string;
    price: number;
    durationMinutes: number;
    occupiesSchedule: boolean;
    quantity: number;
}

export interface SessionOrder {
    professionalProfileId: string | null;
    items: SessionOrderItem[];
    dateTime: string | null;
    address: string | null;
    notes: string | null;
    updatedAt: string;
}

/** Serviço ativo do catálogo, no formato que a ordem precisa. */
export interface CatalogService {
    id: string;
    name: string;
    price: number;
    durationMinutes: number;
    occupiesSchedule: boolean;
    professionalProfileId: string;
}

export function emptyOrder(now: Date = new Date()): SessionOrder {
    return {
        professionalProfileId: null,
        items: [],
        dateTime: null,
        address: null,
        notes: null,
        updatedAt: now.toISOString(),
    };
}

export function isSessionOrder(value: unknown): value is SessionOrder {
    return (
        typeof value === 'object' && value !== null && Array.isArray((value as SessionOrder).items)
    );
}

export function addItem(
    order: SessionOrder,
    service: CatalogService,
    quantity: number,
): { order: SessionOrder } | { error: string } {
    if (
        order.professionalProfileId &&
        order.professionalProfileId !== service.professionalProfileId
    ) {
        return {
            error: `${service.name} é atendido por outro profissional; precisa ser um agendamento separado`,
        };
    }
    const existing = order.items.find(i => i.serviceId === service.id);
    const items = existing
        ? order.items.map(i =>
              i.serviceId === service.id ? { ...i, quantity: i.quantity + quantity } : i,
          )
        : [
              ...order.items,
              {
                  serviceId: service.id,
                  name: service.name,
                  price: service.price,
                  durationMinutes: service.durationMinutes,
                  occupiesSchedule: service.occupiesSchedule,
                  quantity,
              },
          ];
    return {
        order: { ...order, items, professionalProfileId: service.professionalProfileId },
    };
}

export function removeItem(order: SessionOrder, serviceId: string): SessionOrder {
    const items = order.items.filter(i => i.serviceId !== serviceId);
    return {
        ...order,
        items,
        professionalProfileId: items.length > 0 ? order.professionalProfileId : null,
    };
}

export function setDetails(
    order: SessionOrder,
    patch: { dateTime?: string; address?: string; notes?: string; professionalProfileId?: string },
): SessionOrder {
    return {
        ...order,
        ...(patch.dateTime !== undefined ? { dateTime: patch.dateTime } : {}),
        ...(patch.address !== undefined ? { address: patch.address } : {}),
        ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        ...(patch.professionalProfileId !== undefined
            ? { professionalProfileId: patch.professionalProfileId }
            : {}),
    };
}

export function missingFields(order: SessionOrder): string[] {
    const missing: string[] = [];
    if (order.items.length === 0) missing.push('itens');
    if (!order.dateTime) missing.push('horário');
    return missing;
}

export function scheduleDurationMinutes(order: SessionOrder): number {
    return order.items
        .filter(i => i.occupiesSchedule)
        .reduce((sum, i) => sum + i.durationMinutes * i.quantity, 0);
}

/**
 * Duração usada na busca de horários. Ordem sem item que ocupe agenda (só uma
 * lavagem, por exemplo) não tem duração própria: a busca usa o padrão do serviço
 * de disponibilidade.
 */
export function slotDurationFor(order: SessionOrder): number | undefined {
    const duration = scheduleDurationMinutes(order);
    return duration > 0 ? duration : undefined;
}

export function orderTotal(order: SessionOrder): number {
    return order.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
}

export function refreshFromCatalog(
    order: SessionOrder,
    catalog: CatalogService[],
): { order: SessionOrder; changes: string[] } {
    const changes: string[] = [];
    const items: SessionOrderItem[] = [];
    for (const item of order.items) {
        const current = catalog.find(s => s.id === item.serviceId);
        if (!current) {
            changes.push(`${item.name} não está mais disponível`);
            continue;
        }
        // V1: um profissional por ordem. Serviço que mudou de profissional sai da ordem.
        if (
            order.professionalProfileId &&
            current.professionalProfileId !== order.professionalProfileId
        ) {
            changes.push(`${item.name} agora é atendido por outro profissional`);
            continue;
        }
        if (current.price !== item.price) {
            changes.push(
                `${item.name} mudou de ${formatCurrencyBRL(item.price)} para ${formatCurrencyBRL(current.price)}`,
            );
        }
        // Duração e ocupação de agenda mudam o horário a reservar: o cliente precisa saber.
        if (current.durationMinutes !== item.durationMinutes) {
            changes.push(
                `${item.name} mudou de duração: de ${item.durationMinutes} para ${current.durationMinutes} min`,
            );
        }
        if (current.occupiesSchedule !== item.occupiesSchedule) {
            changes.push(
                current.occupiesSchedule
                    ? `${item.name} agora ocupa agenda`
                    : `${item.name} agora não ocupa agenda`,
            );
        }
        items.push({
            ...item,
            name: current.name,
            price: current.price,
            durationMinutes: current.durationMinutes,
            occupiesSchedule: current.occupiesSchedule,
        });
    }
    const refreshed = removeEmptyProfessional({ ...order, items });
    return { order: refreshed, changes };
}

function removeEmptyProfessional(order: SessionOrder): SessionOrder {
    return order.items.length > 0 ? order : { ...order, professionalProfileId: null };
}

function itemLabel(item: SessionOrderItem): string {
    return item.quantity > 1 ? `${item.quantity}x ${item.name}` : item.name;
}

export function aggregateSnapshots(order: SessionOrder): {
    serviceId: string;
    serviceNameSnapshot: string;
    serviceDurationSnapshot: number;
    servicePriceSnapshot: number;
    totalPrice: number;
} {
    const main = order.items.find(i => i.occupiesSchedule) ?? order.items[0];
    return {
        serviceId: main.serviceId,
        serviceNameSnapshot: order.items.map(itemLabel).join(' + '),
        serviceDurationSnapshot: scheduleDurationMinutes(order),
        servicePriceSnapshot: main.price,
        totalPrice: orderTotal(order),
    };
}

export function toAppointmentItems(order: SessionOrder): AppointmentItemSnapshot[] {
    return order.items.map((item, position) => ({
        serviceId: item.serviceId,
        nameSnapshot: item.name,
        priceSnapshot: item.price,
        durationSnapshot: item.durationMinutes,
        occupiesSchedule: item.occupiesSchedule,
        quantity: item.quantity,
        position,
    }));
}
