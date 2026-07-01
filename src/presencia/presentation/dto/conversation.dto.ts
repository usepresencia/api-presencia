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
}

export class ConversationListItemDto {
    id: string;
    clientIdentifier: string;
    displayName?: string;
    autoReplyEnabled: boolean;
    lastMessagePreview: string | null;
    lastMessageAt: string | null;
    updatedAt: string;
}

export class ConversationDetailDto {
    id: string;
    tenantId: string;
    clientIdentifier: string;
    displayName?: string;
    autoReplyEnabled: boolean;
    createdAt: string;
    updatedAt: string;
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
