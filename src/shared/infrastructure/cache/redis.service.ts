/**
 * RedisService
 *
 * Wrapper singleton do ioredis para uso em toda a aplicação.
 * Conecta usando REDIS_URL do ambiente e expõe a instância tipada.
 *
 * @module shared/infrastructure/cache
 * @author Agendaflow
 */
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(RedisService.name);
    private client!: Redis;

    constructor(private readonly config: ConfigService) {}

    onModuleInit(): void {
        const url = this.config.get<string>('REDIS_URL');
        if (!url) {
            throw new Error('REDIS_URL is not configured');
        }

        this.client = new Redis(url, {
            lazyConnect: false,
            maxRetriesPerRequest: 3,
            enableReadyCheck: true,
        });

        this.client.on('connect', () => this.logger.log('[REDIS] Connected'));
        this.client.on('error', (err: Error) =>
            this.logger.error('[REDIS] Connection error', err.message),
        );
    }

    async onModuleDestroy(): Promise<void> {
        await this.client?.quit();
    }

    get redis(): Redis {
        return this.client;
    }

    /**
     * SET com NX (apenas se não existir) e EX (TTL em segundos).
     * Retorna true se a chave foi criada (não existia), false se já existia (duplicata).
     */
    async setNx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
        const result = await this.client.set(key, value, 'EX', ttlSeconds, 'NX');
        return result === 'OK';
    }

    /**
     * GET genérico.
     */
    async get(key: string): Promise<string | null> {
        return this.client.get(key);
    }

    /**
     * SET simples com TTL.
     */
    async set(key: string, value: string, ttlSeconds: number): Promise<void> {
        await this.client.set(key, value, 'EX', ttlSeconds);
    }

    /**
     * GET + parse JSON. Retorna null se chave não existe ou valor inválido.
     */
    async getJson<T>(key: string): Promise<T | null> {
        const raw = await this.client.get(key);
        if (!raw) return null;
        try {
            return JSON.parse(raw) as T;
        } catch {
            return null;
        }
    }

    /**
     * SET + stringify JSON com TTL.
     */
    async setJson<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
        await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    }

    /**
     * Deleta uma chave.
     */
    async del(key: string): Promise<void> {
        await this.client.del(key);
    }
    /**
     * Incrementa o valor de uma chave (útil para rate limiting)
     */
    async incr(key: string): Promise<number> {
        return this.client.incr(key);
    }

    /**
     * Define tempo de expiração para uma chave.
     */
    async expire(key: string, ttlSeconds: number): Promise<boolean> {
        const result = await this.client.expire(key, ttlSeconds);
        return result === 1;
    }

    /**
     * Incrementa um contador de rate-limit atomicamente via Lua script.
     *
     * O script Redis executa INCR + EXPIRE em uma única transação atômica,
     * eliminando a race condition do padrão INCR → (check) → EXPIRE que pode
     * deixar a chave sem TTL em caso de falha entre os dois comandos.
     *
     * @param key - Chave Redis do contador
     * @param ttlSeconds - Janela de tempo em segundos (TTL definido apenas na primeira chamada)
     * @returns O valor atual do contador após o incremento
     */
    async throttledIncr(key: string, ttlSeconds: number): Promise<number> {
        const luaScript = `
            local count = redis.call('INCR', KEYS[1])
            if count == 1 then
                redis.call('EXPIRE', KEYS[1], ARGV[1])
            end
            return count
        `;
        const result = await this.client.eval(luaScript, 1, key, String(ttlSeconds));
        return result as number;
    }
}
