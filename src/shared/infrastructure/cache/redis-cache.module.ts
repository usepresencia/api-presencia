/**
 * RedisCacheModule
 *
 * Módulo global que exporta RedisService para uso em toda a aplicação.
 * Importar em AppModule ou em módulos que precisam de Redis.
 *
 * @module shared/infrastructure/cache
 */
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RedisService } from './redis.service';

@Global()
@Module({
    imports: [ConfigModule],
    providers: [RedisService],
    exports: [RedisService],
})
export class RedisCacheModule {}
