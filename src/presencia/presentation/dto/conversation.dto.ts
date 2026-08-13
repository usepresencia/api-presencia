import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class PostConversationMessageDto {
    @IsString()
    contentText: string;

    @IsOptional()
    @IsString()
    contentImageUrl?: string;

    @IsOptional()
    @IsString()
    contentAudioUrl?: string;
}

export class PostConversationIdMessageDto {
    @IsString()
    contentText: string;

    @IsOptional()
    @IsString()
    contentImageUrl?: string;

    @IsOptional()
    @IsString()
    contentAudioUrl?: string;

    @IsOptional()
    @IsBoolean()
    fromProfessional?: boolean;

    @IsOptional()
    @IsString()
    templateName?: string;

    @IsOptional()
    @IsString()
    templateLanguage?: string;

    @IsOptional()
    @IsString()
    replyToMessageId?: string;
}

export class ConversationListItemDto {
    id: string;
    clientIdentifier: string;
    autoReplyEnabled: boolean;
    presenciaEnabled: boolean;
    lastMessagePreview: string | null;
    lastMessageAt: string | null;
    updatedAt: string;
}

export class ConversationDetailDto {
    id: string;
    tenantId: string;
    clientIdentifier: string;
    autoReplyEnabled: boolean;
    presenciaEnabled: boolean;
    createdAt: string;
    updatedAt: string;
    /** ISO da expiração da janela de 24h da Cloud API; null quando a regra não se aplica. */
    windowExpiresAt: string | null;
    activeEscalationId: string | null;
    escalationReplied: boolean;
}

export class MessageDto {
    id: string;
    conversationId: string;
    sender: string;
    channel: string;
    contentText: string;
    contentImageUrl?: string;
    contentAudioUrl?: string;
    createdAt: string;
    replyTo?: {
        messageId: string;
        senderLabel: string;
        preview: string;
    };
}

export class ToggleAutoReplyResponseDto {
    autoReplyEnabled: boolean;
}

export class StartSandboxConversationDto {
    @IsString()
    @IsNotEmpty()
    contact_id: string;

    @IsString()
    @IsNotEmpty()
    template_id: string;
}
