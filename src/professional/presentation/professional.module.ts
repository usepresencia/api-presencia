import { Module } from '@nestjs/common';
import { AuthModule } from '@/shared/presentation/auth/auth.module';
import { AvailabilityModule } from '@/shared/application/availability/availability.module';
import { MediaModule } from '@/shared/application/media/media.module';
import { PrismaModule } from '@/shared/infrastructure/persistence/prisma.module';
import { PresenciaModule } from '@/presencia/presencia.module';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { ProfessionalGuard } from '@/shared/infrastructure/auth/professional.guard';
import { ProfessionalRoleGuard } from '@/shared/infrastructure/auth/professional-role.guard';
import { ProfessionalController } from '@/professional/presentation/professional.controller';
import { ProfessionalProfileService } from '@/professional/application/profile/profile.service';
import { ProfessionalServicesService } from '@/professional/application/services/services.service';
import { ProfessionalAvailabilityService } from '@/professional/application/availability/availability.service';
import { ProfessionalAppointmentsService } from '@/professional/application/appointments/appointments.service';
import { ProfessionalAddressesService } from '@/professional/application/addresses/addresses.service';
import { ProfessionalReviewsService } from '@/professional/application/reviews/reviews.service';
import { ProfessionalContactsService } from '@/professional/application/contacts/contacts.service';
import { AppointmentSignalService } from '@/professional/application/signals/appointment-signal.service';
import { AppointmentNotificationService } from '@/shared/application/notifications/appointment-notification.service';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { GoogleCalendarService } from '@/integrations/google/google-calendar.service';
import { EmailIntegrationModule } from '@/integrations/email/email-integration.module';

@Module({
    imports: [
        AuthModule,
        AvailabilityModule,
        MediaModule,
        PrismaModule,
        PresenciaModule,
        EmailIntegrationModule,
    ],
    controllers: [ProfessionalController],
    providers: [
        ProfessionalProfileService,
        ProfessionalServicesService,
        ProfessionalAvailabilityService,
        ProfessionalAppointmentsService,
        ProfessionalAddressesService,
        ProfessionalReviewsService,
        ProfessionalContactsService,
        AppointmentSignalService,
        AppointmentNotificationService,
        GoogleOAuthService,
        GoogleCalendarService,
        TenantEntitlementGuard,
        ProfessionalGuard,
        ProfessionalRoleGuard,
    ],
    exports: [
        ProfessionalProfileService,
        ProfessionalServicesService,
        ProfessionalAvailabilityService,
        ProfessionalAppointmentsService,
        ProfessionalAddressesService,
        ProfessionalReviewsService,
        ProfessionalContactsService,
        AppointmentSignalService,
    ],
})
export class ProfessionalModule {}
