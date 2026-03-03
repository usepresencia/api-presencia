import { Inject, Injectable } from '@nestjs/common';
import type { IIntentStrategy, Intent, IntentDetectionInput } from '../../domain/intent-strategy';

@Injectable()
export class IntentDetectorService {
    constructor(
        @Inject('IIntentStrategy')
        private readonly strategy: IIntentStrategy,
    ) {}

    /**
     * Detects intent from the given input using the configured strategy.
     * @param input - conversationId and lastUserMessage (and optional context)
     * @returns Detected intent (booking, cancel, inquiry, greeting, other)
     */
    async detect(input: IntentDetectionInput): Promise<Intent> {
        return this.strategy.detect(input);
    }
}
