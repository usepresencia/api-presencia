import { Injectable } from '@nestjs/common';
import type { ConversationMode } from '@prisma/client';
import type { IPresenciaStrategy } from './presencia-strategy.interface';

@Injectable()
export class PresenciaContextFactory {
    private readonly strategies: IPresenciaStrategy[];

    constructor(strategies: IPresenciaStrategy[]) {
        this.strategies = strategies;
    }

    create(mode: ConversationMode): IPresenciaStrategy {
        return (
            this.strategies.find(s => s.getMode() === mode) ??
            this.strategies.find(s => s.getMode() === 'external')!
        );
    }
}
