import { Module } from '@nestjs/common';
import { AuthModule } from '@/shared/presentation/auth/auth.module';
import { AvailabilityModule } from '@/shared/application/availability/availability.module';
import { PresenciaModule } from '@/presencia/presencia.module';
import { ClientController } from '@/client/presentation/client.controller';
import { ProfessionalsService } from '@/client/application/professionals/professionals.service';
import { AppointmentsService } from '@/client/application/appointments/appointments.service';
import { ReviewsService } from '@/client/application/reviews/reviews.service';
import { FavoritesService } from '@/client/application/favorites/favorites.service';
import { NotificationsService } from '@/client/application/notifications/notifications.service';
import { AppointmentNotificationService } from '@/shared/application/notifications/appointment-notification.service';

@Module({
    imports: [AuthModule, AvailabilityModule, PresenciaModule],
    controllers: [ClientController],
    providers: [
        ProfessionalsService,
        AppointmentsService,
        ReviewsService,
        FavoritesService,
        NotificationsService,
        AppointmentNotificationService,
    ],
    exports: [
        ProfessionalsService,
        AppointmentsService,
        ReviewsService,
        FavoritesService,
        NotificationsService,
    ],
})
export class ClientModule {}
