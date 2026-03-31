/**
 * Rotas do contexto profissional: perfil, serviços, agenda, agendamentos, contatos, reviews, Google Calendar.
 * @module professional/presentation
 * @author Agendaflow <@agendaflow.com.br>
 */
import {
    BadRequestException,
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    NotFoundException,
    Param,
    ParseEnumPipe,
    Patch,
    Post,
    Put,
    Query,
    Req,
    UseGuards,
} from '@nestjs/common';
import { AppointmentStatus, ContactStage } from '@prisma/client';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { ProfessionalGuard } from '@/shared/infrastructure/auth/professional.guard';
import { ProfessionalRoleGuard } from '@/shared/infrastructure/auth/professional-role.guard';
import { TenantContext } from '@/shared/infrastructure/auth/tenant-context.decorator';
import { CurrentUser } from '@/shared/infrastructure/auth/current-user.decorator';
import { ProfessionalProfileService } from '@/professional/application/profile/profile.service';
import { ProfessionalServicesService } from '@/professional/application/services/services.service';
import { ProfessionalAvailabilityService } from '@/professional/application/availability/availability.service';
import { ProfessionalAppointmentsService } from '@/professional/application/appointments/appointments.service';
import { ProfessionalAddressesService } from '@/professional/application/addresses/addresses.service';
import { ProfessionalReviewsService } from '@/professional/application/reviews/reviews.service';
import {
    ProfessionalContactsService,
    type ListContactsFilters,
} from '@/professional/application/contacts/contacts.service';
import {
    AppointmentSignalService,
    type SubmitSignalDto,
} from '@/professional/application/signals/appointment-signal.service';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { GoogleCalendarService } from '@/integrations/google/google-calendar.service';
import { GOOGLE_CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { IGoogleCalendarConnectionRepository } from '@/shared/model/repositories/google-calendar.repository.interface';
import { Inject } from '@nestjs/common';
import { UpdateProfessionalProfileDto } from '@/professional/presentation/dto/update-professional-profile.dto';
import { CreateProfessionalProfileDto } from '@/professional/presentation/dto/create-professional-profile.dto';
import { CreateServiceDto } from '@/professional/presentation/dto/create-service.dto';
import { UpdateServiceDto } from '@/professional/presentation/dto/update-service.dto';
import { PutAvailabilityDto } from '@/professional/presentation/dto/availability-item.dto';
import { CancelAppointmentDto } from '@/shared/presentation/common/dto/cancel-appointment.dto';
import { CreateAddressDto } from '@/professional/presentation/dto/create-address.dto';
import { UpdateAddressDto } from '@/professional/presentation/dto/update-address.dto';
import { CreateContactDto } from '@/professional/presentation/dto/create-contact.dto';
import { UpdateContactDto } from '@/professional/presentation/dto/update-contact.dto';
import { CreateProfessionalAppointmentDto } from '@/professional/presentation/dto/create-appointment.dto';
import { AvailabilitySlotsService } from '@/shared/application/availability/availability-slots.service';

@Controller('professional')
@UseGuards(FirebaseAuthGuard, TenantIsolationGuard, TenantEntitlementGuard)
export class ProfessionalController {
    constructor(
        private readonly profileService: ProfessionalProfileService,
        private readonly servicesService: ProfessionalServicesService,
        private readonly availabilityService: ProfessionalAvailabilityService,
        private readonly availabilitySlotsService: AvailabilitySlotsService,
        private readonly appointmentsService: ProfessionalAppointmentsService,
        private readonly addressesService: ProfessionalAddressesService,
        private readonly reviewsService: ProfessionalReviewsService,
        private readonly contactsService: ProfessionalContactsService,
        private readonly signalService: AppointmentSignalService,
        private readonly googleOAuth: GoogleOAuthService,
        private readonly googleCalendar: GoogleCalendarService,
        @Inject(GOOGLE_CALENDAR_CONNECTION_REPOSITORY)
        private readonly googleConnections: IGoogleCalendarConnectionRepository,
    ) {}

    @Get('me')
    @UseGuards(ProfessionalGuard)
    async getMe(@Req() req: { tenantId: string; professionalProfileId: string }) {
        const profile = await this.profileService.getMyProfile(
            req.tenantId,
            req.professionalProfileId,
        );
        if (!profile) throw new NotFoundException('Perfil não encontrado');
        return profile;
    }

    @Patch('me')
    @UseGuards(ProfessionalGuard)
    async updateMe(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Body() body: UpdateProfessionalProfileDto,
    ) {
        return this.profileService.updateMyProfile(req.tenantId, req.professionalProfileId, body);
    }

    /** Cria perfil profissional para o usuário no tenant. */
    @Post('me')
    @HttpCode(HttpStatus.CREATED)
    @UseGuards(ProfessionalRoleGuard)
    async createMe(
        @TenantContext() ctx: { tenantId: string; userId: string },
        @CurrentUser() user: { userId: string },
        @Body() body: CreateProfessionalProfileDto,
    ) {
        return this.profileService.createMyProfile(ctx.tenantId, user.userId, body);
    }

    @Get('me/services')
    @UseGuards(ProfessionalGuard)
    async listMyServices(
        @Req() req: { professionalProfileId: string },
        @Query('includeInactive') includeInactive?: string,
    ) {
        const include = includeInactive === 'true' || includeInactive === '1';
        return this.servicesService.listMyServices(req.professionalProfileId, include);
    }

    @Post('me/services')
    @HttpCode(HttpStatus.CREATED)
    @UseGuards(ProfessionalGuard)
    async createService(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Body() body: CreateServiceDto,
    ) {
        return this.servicesService.createService(req.tenantId, req.professionalProfileId, body);
    }

    @Patch('me/services/:id')
    @UseGuards(ProfessionalGuard)
    async updateService(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Param('id') id: string,
        @Body() body: UpdateServiceDto,
    ) {
        return this.servicesService.updateService(
            req.tenantId,
            req.professionalProfileId,
            id,
            body,
        );
    }

    @Delete('me/services/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async deleteService(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Param('id') id: string,
    ) {
        await this.servicesService.deleteService(req.tenantId, req.professionalProfileId, id);
    }

    @Get('me/availability')
    @UseGuards(ProfessionalGuard)
    async listMyAvailability(@Req() req: { professionalProfileId: string }) {
        return this.availabilityService.listMyAvailability(req.professionalProfileId);
    }

    @Put('me/availability')
    @UseGuards(ProfessionalGuard)
    async putMyAvailability(
        @Req() req: { professionalProfileId: string },
        @Body() body: PutAvailabilityDto,
    ) {
        return this.availabilityService.putMyAvailability(req.professionalProfileId, body.items);
    }

    @Get('me/slots')
    @UseGuards(ProfessionalGuard)
    async getMySlots(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Query('date') date?: string,
        @Query('serviceId') serviceId?: string,
    ) {
        if (!date?.trim()) {
            throw new BadRequestException('Query date (YYYY-MM-DD) é obrigatória');
        }
        return this.availabilitySlotsService.getAvailableSlots(
            req.tenantId,
            req.professionalProfileId,
            date.trim(),
            serviceId?.trim() ? { serviceId: serviceId.trim() } : undefined,
        );
    }

    @Get('me/appointments')
    @UseGuards(ProfessionalGuard)
    async listMyAppointments(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Query('status', new ParseEnumPipe(AppointmentStatus, { optional: true }))
        status?: AppointmentStatus,
        @Query('dateFrom') dateFrom?: string,
        @Query('dateTo') dateTo?: string,
    ) {
        const dateFromDate = dateFrom ? new Date(dateFrom) : undefined;
        const dateToDate = dateTo ? new Date(dateTo) : undefined;
        return this.appointmentsService.listMyAppointments(
            req.tenantId,
            req.professionalProfileId,
            {
                status,
                dateFrom: dateFromDate,
                dateTo: dateToDate,
            },
        );
    }

    @Post('me/appointments')
    @HttpCode(HttpStatus.CREATED)
    @UseGuards(ProfessionalGuard)
    async createAppointment(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Body() body: CreateProfessionalAppointmentDto,
    ) {
        return this.appointmentsService.create(req.tenantId, req.professionalProfileId, body);
    }

    @Get('me/appointments/next')
    @UseGuards(ProfessionalGuard)
    async getNextAppointment(@Req() req: { tenantId: string; professionalProfileId: string }) {
        const next = await this.appointmentsService.getNext(
            req.tenantId,
            req.professionalProfileId,
        );
        if (!next) throw new NotFoundException('Nenhum próximo agendamento');
        return next;
    }

    @Get('me/appointments/stats')
    @UseGuards(ProfessionalGuard)
    async getAppointmentStats(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Query('dateFrom') dateFrom?: string,
        @Query('dateTo') dateTo?: string,
    ) {
        const dateFromDate = dateFrom ? new Date(dateFrom) : undefined;
        const dateToDate = dateTo ? new Date(dateTo) : undefined;
        return this.appointmentsService.getMyAppointmentStats(
            req.tenantId,
            req.professionalProfileId,
            dateFromDate,
            dateToDate,
        );
    }

    @Get('me/appointments/upcoming')
    @UseGuards(ProfessionalGuard)
    async getUpcomingAppointments(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Query('limit') limitStr?: string,
    ) {
        const limit = limitStr != null ? Math.max(1, parseInt(limitStr, 10) || 5) : 5;
        return this.appointmentsService.getUpcomingAppointments(
            req.tenantId,
            req.professionalProfileId,
            limit,
        );
    }

    @Get('me/appointments/recent')
    @UseGuards(ProfessionalGuard)
    async getRecentAppointments(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Query('limit') limitStr?: string,
    ) {
        const limit = limitStr != null ? Math.max(1, parseInt(limitStr, 10) || 5) : 5;
        return this.appointmentsService.getRecentAppointments(
            req.tenantId,
            req.professionalProfileId,
            limit,
        );
    }

    @Get('me/stats')
    @UseGuards(ProfessionalGuard)
    async getMeStats(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Query('includeAutomationActivity') includeAutomationActivity?: string,
    ) {
        const include = includeAutomationActivity === 'true' || includeAutomationActivity === '1';
        if (!include) {
            return {};
        }
        const automationActivity = await this.appointmentsService.getAutomationActivity(
            req.tenantId,
            req.professionalProfileId,
        );
        return { automationActivity };
    }

    @Get('me/pending-client-reviews')
    @UseGuards(ProfessionalGuard)
    async listPendingClientReviews(
        @Req() req: { tenantId: string; professionalProfileId: string },
    ) {
        return this.appointmentsService.getPendingClientReviews(
            req.tenantId,
            req.professionalProfileId,
        );
    }

    @Get('me/appointments/:id')
    @UseGuards(ProfessionalGuard)
    async getAppointmentById(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Param('id') id: string,
    ) {
        const details = await this.appointmentsService.getById(
            req.tenantId,
            req.professionalProfileId,
            id,
        );
        if (!details) throw new NotFoundException('Agendamento não encontrado');
        return details;
    }

    @Post('me/appointments/:id/cancel')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async cancelAppointment(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Param('id') id: string,
        @Body() body: CancelAppointmentDto,
    ) {
        await this.appointmentsService.cancel(
            req.tenantId,
            req.professionalProfileId,
            id,
            body?.reason,
        );
    }

    @Post('me/appointments/:id/finalize')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async finalizeAppointment(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Param('id') id: string,
    ) {
        await this.appointmentsService.finalize(req.tenantId, req.professionalProfileId, id);
    }

    @Get('me/addresses')
    @UseGuards(ProfessionalGuard)
    async listMyAddresses(@Req() req: { professionalProfileId: string }) {
        return this.addressesService.listMyAddresses(req.professionalProfileId);
    }

    @Post('me/addresses')
    @HttpCode(HttpStatus.CREATED)
    @UseGuards(ProfessionalGuard)
    async createAddress(
        @Req() req: { professionalProfileId: string },
        @Body() body: CreateAddressDto,
    ) {
        return this.addressesService.createAddress(req.professionalProfileId, body);
    }

    @Patch('me/addresses/:id')
    @UseGuards(ProfessionalGuard)
    async updateAddress(
        @Req() req: { professionalProfileId: string },
        @Param('id') id: string,
        @Body() body: UpdateAddressDto,
    ) {
        return this.addressesService.updateAddress(req.professionalProfileId, id, body);
    }

    @Delete('me/addresses/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async deleteAddress(@Req() req: { professionalProfileId: string }, @Param('id') id: string) {
        await this.addressesService.deleteAddress(req.professionalProfileId, id);
    }

    @Get('me/reviews')
    @UseGuards(ProfessionalGuard)
    async listMyReviews(
        @Req() req: { professionalProfileId: string },
        @Query('limit') limit?: string,
    ) {
        const take = limit ? Math.min(100, Math.max(1, parseInt(limit, 10))) : 50;
        return this.reviewsService.listMyReviews(req.professionalProfileId, take);
    }

    @Post('me/contacts')
    @HttpCode(HttpStatus.CREATED)
    @UseGuards(ProfessionalGuard)
    async createContact(@Req() req: { tenantId: string }, @Body() body: CreateContactDto) {
        return this.contactsService.create(req.tenantId, body);
    }

    @Get('me/contacts')
    @UseGuards(ProfessionalGuard)
    async listMyContacts(
        @Req() req: { tenantId: string },
        @Query('search') search?: string,
        @Query('stage', new ParseEnumPipe(ContactStage, { optional: true })) stage?: ContactStage,
        @Query('tag') tag?: string,
        @Query('limit') limitStr?: string,
        @Query('cursor') cursor?: string,
    ) {
        const filters: ListContactsFilters = {
            search,
            stage,
            tag,
            cursor,
        };
        if (limitStr != null) {
            const n = parseInt(limitStr, 10);
            if (!Number.isNaN(n)) filters.limit = Math.min(100, Math.max(1, n));
        }
        return this.contactsService.list(req.tenantId, filters);
    }

    @Patch('me/contacts/:id')
    @UseGuards(ProfessionalGuard)
    async updateContact(
        @Req() req: { tenantId: string },
        @Param('id') id: string,
        @Body() body: UpdateContactDto,
    ) {
        return this.contactsService.update(req.tenantId, id, body);
    }

    @Delete('me/contacts/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async deleteContact(@Req() req: { tenantId: string }, @Param('id') id: string) {
        await this.contactsService.delete(req.tenantId, id);
    }

    @Post('me/appointments/:id/signal')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async submitAppointmentSignal(
        @Req() req: { tenantId: string },
        @Param('id') appointmentId: string,
        @Body() body: SubmitSignalDto,
    ) {
        await this.signalService.submitSignal(req.tenantId, appointmentId, body);
    }

    @Get('me/google-calendar/connection')
    @UseGuards(ProfessionalGuard)
    async getGoogleCalendarConnection(
        @Req() req: { tenantId: string; professionalProfileId: string },
    ) {
        const conn = await this.googleConnections.findByProfessionalProfileId(
            req.tenantId,
            req.professionalProfileId,
        );
        if (!conn) return { connection: null };
        return {
            connection: {
                id: conn.id,
                calendarId: conn.calendarId,
                googleUserId: conn.googleUserId,
                watchActive: !!(
                    conn.watchChannelId &&
                    conn.watchExpiration &&
                    conn.watchExpiration > new Date()
                ),
                watchExpiration: conn.watchExpiration?.toISOString() ?? null,
                createdAt: (conn as any).createdAt?.toISOString?.() ?? null,
            },
        };
    }

    @Get('me/google-calendar/auth-url')
    @UseGuards(ProfessionalGuard)
    getGoogleCalendarAuthUrl(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @CurrentUser() user: { userId: string },
    ) {
        const state = Buffer.from(
            JSON.stringify({
                tenantId: req.tenantId,
                userId: user.userId,
                professionalProfileId: req.professionalProfileId,
            }),
            'utf8',
        ).toString('base64url');
        const url = this.googleOAuth.getAuthUrl(state);
        return { url };
    }

    @Post('me/google-calendar/watch')
    @UseGuards(ProfessionalGuard)
    async startGoogleCalendarWatch(
        @Req() req: { tenantId: string; professionalProfileId: string },
    ) {
        const connection = await this.googleConnections.findByProfessionalProfileId(
            req.tenantId,
            req.professionalProfileId,
        );
        if (!connection) {
            throw new NotFoundException('Google Calendar connection not found');
        }
        const callbackUrl = 'https://<seu-dominio>/webhook/google/calendar';
        await this.googleCalendar.startWatch(connection, callbackUrl);
        return { watchChannelId: connection.watchChannelId };
    }
}
