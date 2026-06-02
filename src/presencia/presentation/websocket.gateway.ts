import {
    WebSocketGateway,
    WebSocketServer,
    OnGatewayConnection,
    OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server } from 'ws';
import { Injectable } from '@nestjs/common';
import { AuthService } from '@/shared/application/auth/auth.service';

export interface NewMessagePayload {
    conversationId: string;
    messageId: string;
    sender: string;
    channel: string;
    contentText: string;
    createdAt: string;
}

/** Builds NewMessagePayload from conversationId and a message object (for emitNewMessage). */
export function toNewMessagePayload(
    conversationId: string,
    message: {
        id: string;
        sender: string;
        channel: string;
        contentText: string;
        createdAt: Date;
    },
): NewMessagePayload {
    return {
        conversationId,
        messageId: message.id,
        sender: message.sender,
        channel: message.channel,
        contentText: message.contentText,
        createdAt: message.createdAt.toISOString(),
    };
}

type ClientWs = import('ws').WebSocket;

@Injectable()
@WebSocketGateway({ path: '/ws/presencia' })
export class PresenciaWebSocketGateway implements OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server!: Server;

    private readonly tenantClients = new Map<string, Set<ClientWs>>();

    constructor(private readonly authService: AuthService) {}

    /** Validates token and tenant access via AuthService, then joins the client to the tenant room. */
    async handleConnection(
        client: ClientWs,
        request: import('http').IncomingMessage,
    ): Promise<void> {
        const url = request.url ?? '';
        const params = new URLSearchParams(url.includes('?') ? url.split('?')[1] : '');
        const token = params.get('token');
        const tenantId = params.get('tenantId');
        if (!token || !tenantId) {
            client.close(4001, 'Missing token or tenantId');
            return;
        }
        try {
            const result = await this.authService.validateTokenAndTenantAccess(token, tenantId);
            if (!result) {
                client.close(4003, 'Access denied to tenant');
                return;
            }
            if (!this.tenantClients.has(tenantId)) {
                this.tenantClients.set(tenantId, new Set());
            }
            this.tenantClients.get(tenantId)!.add(client);
            client.on('close', () => {
                this.tenantClients.get(tenantId)?.delete(client);
            });
        } catch {
            client.close(4002, 'Invalid token');
        }
    }

    handleDisconnect(_client: ClientWs): void {
        this.tenantClients.forEach(set => set.delete(_client));
    }

    /** Broadcasts a new_message event to all connected clients for the given tenant. */
    emitNewMessage(tenantId: string, payload: NewMessagePayload): void {
        const clients = this.tenantClients.get(tenantId);
        if (!clients) return;
        const msg = JSON.stringify({ event: 'new_message', data: payload });
        clients.forEach(ws => {
            if (ws.readyState === 1) {
                ws.send(msg);
            }
        });
    }

    /** Broadcasts a conversation_updated event when a conversation is created or its identifier changes. */
    emitConversationUpdated(
        tenantId: string,
        payload: { conversationId: string; clientIdentifier: string; contactId: string | null },
    ): void {
        const clients = this.tenantClients.get(tenantId);
        if (!clients) return;
        const msg = JSON.stringify({ event: 'conversation_updated', data: payload });
        clients.forEach(ws => {
            if (ws.readyState === 1) {
                ws.send(msg);
            }
        });
    }

    /** Broadcasts a presencia_status event when AI gets disabled/enabled for a conversation. */
    emitPresenciaStatusChange(tenantId: string, conversationId: string, isEnabled: boolean): void {
        const clients = this.tenantClients.get(tenantId);
        if (!clients) return;
        const msg = JSON.stringify({
            event: 'presencia_status',
            data: { conversationId, isEnabled },
        });
        clients.forEach(ws => {
            if (ws.readyState === 1) {
                ws.send(msg);
            }
        });
    }
}
