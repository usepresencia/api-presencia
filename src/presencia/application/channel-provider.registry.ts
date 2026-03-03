import { Injectable } from '@nestjs/common';
import type { IMessagingChannelProvider } from '../domain/messaging-channel.provider';
import type { MessageChannel } from '../domain/conversation.types';

@Injectable()
export class ChannelProviderRegistry {
    private readonly providers = new Map<MessageChannel, IMessagingChannelProvider>();

    /** Registers a channel provider for its channel. */
    register(provider: IMessagingChannelProvider): void {
        this.providers.set(provider.channel, provider);
    }

    /** Returns the provider for the given channel, or undefined. */
    get(channel: MessageChannel): IMessagingChannelProvider | undefined {
        return this.providers.get(channel);
    }
}
