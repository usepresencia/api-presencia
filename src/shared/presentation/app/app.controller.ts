/**
 * Health check da API.
 * @module shared/presentation/app
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppService } from '@/shared/presentation/app/app.service';

@Controller()
export class AppController {
    constructor(
        private readonly appService: AppService,
        private readonly config: ConfigService,
    ) {}

    @Get('health')
    getHealth() {
        return this.appService.getHealth();
    }

    @Get('config/public')
    getPublicConfig() {
        return {
            meta: {
                appId: this.config.get<string>('META_APP_ID') ?? null,
                configId: this.config.get<string>('META_CONFIG_ID') ?? null,
            },
        };
    }
}
