import { Global, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RedisCacheService } from './redis-cache.service';
import { REDIS_CLIENT, REDIS_SUBSCRIBER } from './redis.constants';

const buildRedis = (url: string): Redis =>
    new Redis(url, {
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
        lazyConnect: false,
    });

@Global()
@Module({
    imports: [ConfigModule],
    providers: [
        {
            provide: REDIS_CLIENT,
            inject: [ConfigService],
            useFactory: (config: ConfigService) => {
                const url = config.get<string>('REDIS_URL');
                if (!url) {
                    throw new Error('REDIS_URL not configured');
                }
                const client = buildRedis(url);
                const logger = new Logger('RedisClient');
                client.on('error', err => logger.error(`Redis error: ${err.message}`));
                client.on('connect', () => logger.log('Redis client connected'));
                return client;
            },
        },
        {
            provide: REDIS_SUBSCRIBER,
            inject: [ConfigService],
            useFactory: (config: ConfigService) => {
                const url = config.get<string>('REDIS_URL');
                if (!url) {
                    throw new Error('REDIS_URL not configured');
                }
                return buildRedis(url);
            },
        },
        RedisCacheService,
    ],
    exports: [RedisCacheService, REDIS_CLIENT, REDIS_SUBSCRIBER],
})
export class RedisModule implements OnApplicationShutdown {
    private readonly logger = new Logger(RedisModule.name);

    constructor() {}

    async onApplicationShutdown(): Promise<void> {
        this.logger.log('Redis module shutting down');
    }
}
