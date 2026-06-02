import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT, REDIS_SUBSCRIBER } from './redis.constants';

@Injectable()
export class RedisCacheService {
    private readonly logger = new Logger(RedisCacheService.name);
    private readonly subscriptions = new Map<string, (ch: string, msg: string) => void>();

    constructor(
        @Inject(REDIS_CLIENT) private readonly client: Redis,
        @Inject(REDIS_SUBSCRIBER) private readonly subscriber: Redis,
    ) {}

    async getJson<T>(key: string): Promise<T | null> {
        const raw = await this.client.get(key);
        if (!raw) return null;
        try {
            return JSON.parse(raw) as T;
        } catch {
            this.logger.warn(`[REDIS_CACHE] Invalid JSON at key ${key}`);
            return null;
        }
    }

    async setJson<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
        const raw = JSON.stringify(value);
        if (ttlSeconds && ttlSeconds > 0) {
            await this.client.set(key, raw, 'EX', ttlSeconds);
        } else {
            await this.client.set(key, raw);
        }
    }

    async del(key: string): Promise<number> {
        return this.client.del(key);
    }

    async setNx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
        const result = await this.client.set(key, value, 'EX', ttlSeconds, 'NX');
        return result === 'OK';
    }

    async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
        const lua = `
            local count = redis.call('INCR', KEYS[1])
            if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
            return count
        `;
        const result = await this.client.eval(lua, 1, key, String(ttlSeconds));
        return result as number;
    }

    async publish(channel: string, message: string): Promise<void> {
        await this.client.publish(channel, message);
    }

    subscribe(channel: string, handler: (message: string) => void): void {
        if (this.subscriptions.has(channel)) {
            this.logger.warn(`[REDIS_CACHE] Already subscribed to channel ${channel} — ignoring`);
            return;
        }

        const wrappedHandler = (ch: string, message: string) => {
            if (ch === channel) handler(message);
        };

        this.subscriptions.set(channel, wrappedHandler);

        void this.subscriber.subscribe(channel, err => {
            if (err) {
                this.logger.error(
                    `[REDIS_CACHE] Failed to subscribe to ${channel}: ${err.message}`,
                );
                this.subscriptions.delete(channel);
            }
        });

        this.subscriber.on('message', wrappedHandler);
    }

    unsubscribe(channel: string): void {
        const handler = this.subscriptions.get(channel);
        if (!handler) return;
        this.subscriber.removeListener('message', handler);
        this.subscriptions.delete(channel);
        void this.subscriber.unsubscribe(channel);
    }
}
