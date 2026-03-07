/**
 * Health check e informações da API (versão, ambiente).
 * @module shared/presentation/app
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface HealthCheckResponse {
    status: string;
    service: string;
    timestamp: string;
    version: string;
    environment: string;
}

@Injectable()
export class AppService {
    constructor(private readonly config: ConfigService) {}

    getHealth(): HealthCheckResponse {
        const packageJson = require('../../../../package.json');

        return {
            status: 'ok',
            service: 'agendaflow-api',
            timestamp: new Date().toISOString(),
            version: packageJson.version || '1.0.0',
            environment: this.config.get<string>('NODE_ENV') ?? 'development',
        };
    }
}
