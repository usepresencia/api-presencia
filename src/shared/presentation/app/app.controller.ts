/**
 * Health check da API.
 * @module shared/presentation/app
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Controller, Get } from '@nestjs/common';
import { AppService } from '@/shared/presentation/app/app.service';

@Controller()
export class AppController {
    constructor(private readonly appService: AppService) {}

    @Get('health')
    getHealth() {
        return this.appService.getHealth();
    }
}
