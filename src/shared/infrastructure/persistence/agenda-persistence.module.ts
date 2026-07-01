import { Global, Module } from '@nestjs/common';
import { ProfessionalPrismaRepository } from '@/shared/infrastructure/persistence/professional.prisma.repository';
import { ServicePrismaRepository } from '@/shared/infrastructure/persistence/service.prisma.repository';
import { AppointmentPrismaRepository } from '@/shared/infrastructure/persistence/appointment.prisma.repository';
import { ReviewPrismaRepository } from '@/shared/infrastructure/persistence/review.prisma.repository';
import { FavoritePrismaRepository } from '@/shared/infrastructure/persistence/favorite.prisma.repository';
import { NotificationPrismaRepository } from '@/shared/infrastructure/persistence/notification.prisma.repository';
import {
    CalendarBlockPrismaRepository,
    GoogleCalendarConnectionPrismaRepository,
} from '@/shared/infrastructure/persistence/google-calendar.prisma.repository';
import { UserNotificationPreferencesPrismaRepository } from '@/shared/infrastructure/persistence/user-notification-preferences.prisma.repository';
import { EmailIntegrationConnectionPrismaRepository } from '@/shared/infrastructure/persistence/email-integration.prisma.repository';
import { CalendarConnectionPrismaRepository } from '@/integrations/calendar/calendar-connection.prisma.repository';

export const PROFESSIONAL_REPOSITORY = Symbol('IProfessionalRepository');
export const SERVICE_REPOSITORY = Symbol('IServiceRepository');
export const APPOINTMENT_REPOSITORY = Symbol('IAppointmentRepository');
export const REVIEW_REPOSITORY = Symbol('IReviewRepository');
export const FAVORITE_REPOSITORY = Symbol('IFavoriteRepository');
export const NOTIFICATION_REPOSITORY = Symbol('INotificationRepository');
export const USER_NOTIFICATION_PREFERENCES_REPOSITORY = Symbol(
    'IUserNotificationPreferencesRepository',
);
export const GOOGLE_CALENDAR_CONNECTION_REPOSITORY = Symbol('IGoogleCalendarConnectionRepository');
export const CALENDAR_CONNECTION_REPOSITORY = Symbol('ICalendarConnectionRepository');
export const CALENDAR_BLOCK_REPOSITORY = Symbol('ICalendarBlockRepository');
export const EMAIL_INTEGRATION_CONNECTION_REPOSITORY = Symbol(
    'IEmailIntegrationConnectionRepository',
);

@Global()
@Module({
    providers: [
        { provide: PROFESSIONAL_REPOSITORY, useClass: ProfessionalPrismaRepository },
        { provide: SERVICE_REPOSITORY, useClass: ServicePrismaRepository },
        { provide: APPOINTMENT_REPOSITORY, useClass: AppointmentPrismaRepository },
        { provide: REVIEW_REPOSITORY, useClass: ReviewPrismaRepository },
        { provide: FAVORITE_REPOSITORY, useClass: FavoritePrismaRepository },
        { provide: NOTIFICATION_REPOSITORY, useClass: NotificationPrismaRepository },
        {
            provide: USER_NOTIFICATION_PREFERENCES_REPOSITORY,
            useClass: UserNotificationPreferencesPrismaRepository,
        },
        {
            provide: GOOGLE_CALENDAR_CONNECTION_REPOSITORY,
            useClass: GoogleCalendarConnectionPrismaRepository,
        },
        {
            provide: CALENDAR_CONNECTION_REPOSITORY,
            useClass: CalendarConnectionPrismaRepository,
        },
        {
            provide: CALENDAR_BLOCK_REPOSITORY,
            useClass: CalendarBlockPrismaRepository,
        },
        {
            provide: EMAIL_INTEGRATION_CONNECTION_REPOSITORY,
            useClass: EmailIntegrationConnectionPrismaRepository,
        },
    ],
    exports: [
        PROFESSIONAL_REPOSITORY,
        SERVICE_REPOSITORY,
        APPOINTMENT_REPOSITORY,
        REVIEW_REPOSITORY,
        FAVORITE_REPOSITORY,
        NOTIFICATION_REPOSITORY,
        USER_NOTIFICATION_PREFERENCES_REPOSITORY,
        GOOGLE_CALENDAR_CONNECTION_REPOSITORY,
        CALENDAR_CONNECTION_REPOSITORY,
        CALENDAR_BLOCK_REPOSITORY,
        EMAIL_INTEGRATION_CONNECTION_REPOSITORY,
    ],
})
export class AgendaPersistenceModule {}
