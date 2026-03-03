import { Module } from '@nestjs/common';
import { AvailabilitySlotsService } from './availability-slots.service';

@Module({
    providers: [AvailabilitySlotsService],
    exports: [AvailabilitySlotsService],
})
export class AvailabilityModule {}
