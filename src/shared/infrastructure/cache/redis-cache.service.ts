import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT, REDIS_SUBSCRIBER } from './redis.constants';

@Injectable()
export class RedisCacheService {
    private readonly logger = new Logger(RedisCacheService.name);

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

    /**
     * Set-if-not-exists atômico. Retorna true se inseriu (chave nova), false se já existia.
     * Útil para dedupe de webhooks.
     */
    async setNx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
        const result = await this.client.set(key, value, 'EX', ttlSeconds, 'NX');
        return result === 'OK';
    }

    /**
     * INCR com TTL na primeira escrita. Usado para rate-limit sliding window simples.
     */
    async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
        const pipeline = this.client.multi();
        pipeline.incr(key);
        pipeline.expire(key, ttlSeconds, 'NX');
        const results = await pipeline.exec();
        const count = results?.[0]?.[1] as number | undefined;
        return count ?? 0;
    }

    async publish(channel: string, message: string): Promise<void> {
        await this.client.publish(channel, message);
    }

    subscribe(channel: string, handler: (message: string) => void): void {
        void this.subscriber.subscribe(channel, err => {
            if (err) {
                this.logger.error(
                    `[REDIS_CACHE] Failed to subscribe to ${channel}: ${err.message}`,
                );
            }
        });
        this.subscriber.on('message', (ch, message) => {
            if (ch === channel) handler(message);
        });
    }
}
