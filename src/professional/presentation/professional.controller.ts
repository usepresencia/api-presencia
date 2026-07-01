/**
 * Rotas do contexto profissional: perfil, serviços, agenda, agendamentos, contatos, reviews, Google Calendar.
 * @module professional/presentation
 * @author Presencia <@presencia.com.br>
 */
import {
    BadRequestException,
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Inject,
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
import { ConfigService } from '@nestjs/config';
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
import {
    GOOGLE_CALENDAR_CONNECTION_REPOSITORY,
    EMAIL_INTEGRATION_CONNECTION_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { IGoogleCalendarConnectionRepository } from '@/shared/model/repositories/google-calendar.repository.interface';
import type { IEmailIntegrationConnectionRepository } from '@/shared/model/repositories/email-integration.repository.interface';
import { GmailEmailOAuthService } from '@/integrations/email/gmail/gmail-email-oauth.service';
import { OutlookEmailOAuthService } from '@/integrations/email/outlook/outlook-email-oauth.service';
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
        private readonly config: ConfigService,
        private readonly gmailEmailOAuth: GmailEmailOAuthService,
        private readonly outlookEmailOAuth: OutlookEmailOAuthService,
        @Inject(EMAIL_INTEGRATION_CONNECTION_REPOSITORY)
        private readonly emailIntegrationRepo: IEmailIntegrationConnectionRepository,
    ) {}

    /** Retorna o perfil profissional do usuário autenticado no tenant. */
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

    /** Atualiza dados do perfil profissional do usuário autenticado. */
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

    /** Lista os serviços do profissional autenticado. Inclui inativos se `includeInactive=true`. */
    @Get('me/services')
    @UseGuards(ProfessionalGuard)
    async listMyServices(
        @Req() req: { professionalProfileId: string },
        @Query('includeInactive') includeInactive?: string,
    ) {
        const include = includeInactive === 'true' || includeInactive === '1';
        return this.servicesService.listMyServices(req.professionalProfileId, include);
    }

    /** Cria um novo serviço para o profissional autenticado. */
    @Post('me/services')
    @HttpCode(HttpStatus.CREATED)
    @UseGuards(ProfessionalGuard)
    async createService(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Body() body: CreateServiceDto,
    ) {
        return this.servicesService.createService(req.tenantId, req.professionalProfileId, body);
    }

    /** Atualiza um serviço existente do profissional autenticado. */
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

    /** Remove um serviço do profissional autenticado. */
    @Delete('me/services/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async deleteService(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Param('id') id: string,
    ) {
        await this.servicesService.deleteService(req.tenantId, req.professionalProfileId, id);
    }

    /** Retorna a configuração de disponibilidade semanal do profissional. */
    @Get('me/availability')
    @UseGuards(ProfessionalGuard)
    async listMyAvailability(@Req() req: { professionalProfileId: string }) {
        return this.availabilityService.listMyAvailability(req.professionalProfileId);
    }

    /** Substitui (PUT) toda a configuração de disponibilidade semanal do profissional. */
    @Put('me/availability')
    @UseGuards(ProfessionalGuard)
    async putMyAvailability(
        @Req() req: { professionalProfileId: string },
        @Body() body: PutAvailabilityDto,
    ) {
        return this.availabilityService.putMyAvailability(req.professionalProfileId, body.items);
    }

    /**
     * Retorna os horários disponíveis do profissional para uma data específica.
     * @param date Data no formato `YYYY-MM-DD` (obrigatório).
     * @param serviceId ID do serviço para calcular a duração do slot (opcional).
     */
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

    /**
     * Lista agendamentos do profissional autenticado com filtros opcionais.
     * @param status Filtro por status (`pending`, `confirmed`, `finalized`, `cancelled`).
     * @param dateFrom Data de início do intervalo (ISO 8601).
     * @param dateTo Data de fim do intervalo (ISO 8601).
     */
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

    /** Cria um agendamento em nome do profissional autenticado. */
    @Post('me/appointments')
    @HttpCode(HttpStatus.CREATED)
    @UseGuards(ProfessionalGuard)
    async createAppointment(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Body() body: CreateProfessionalAppointmentDto,
    ) {
        return this.appointmentsService.create(req.tenantId, req.professionalProfileId, body);
    }

    /**
     * Retorna o próximo agendamento futuro (pending/confirmed) do profissional.
     * @throws NotFoundException se não houver agendamentos futuros.
     */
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

    /**
     * Retorna contagens de agendamentos agrupadas por status para o profissional.
     * @param dateFrom Data de início do intervalo (ISO 8601, opcional).
     * @param dateTo Data de fim do intervalo (ISO 8601, opcional).
     */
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

    /**
     * Lista os próximos agendamentos futuros do profissional.
     * @param limitStr Número máximo de resultados (padrão 5, mínimo 1).
     */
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

    /**
     * Lista os agendamentos recentes (finalizados/cancelados) do profissional.
     * @param limitStr Número máximo de resultados (padrão 5, mínimo 1).
     */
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

    /**
     * Retorna métricas gerais do profissional.
     * Quando `includeAutomationActivity=true`, inclui dados de atividade da automação proativa.
     */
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

    /** Lista agendamentos finalizados que aguardam avaliação do cliente. */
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

    /**
     * Retorna os detalhes de um agendamento pelo ID.
     * @throws NotFoundException se o agendamento não existir ou não pertencer ao profissional.
     */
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

    /** Cancela um agendamento com motivo opcional. */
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

    /** Finaliza um agendamento confirmado. */
    @Post('me/appointments/:id/finalize')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async finalizeAppointment(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Param('id') id: string,
    ) {
        await this.appointmentsService.finalize(req.tenantId, req.professionalProfileId, id);
    }

    /** Lista os endereços de atendimento do profissional. */
    @Get('me/addresses')
    @UseGuards(ProfessionalGuard)
    async listMyAddresses(@Req() req: { professionalProfileId: string }) {
        return this.addressesService.listMyAddresses(req.professionalProfileId);
    }

    /** Cria um novo endereço de atendimento para o profissional. */
    @Post('me/addresses')
    @HttpCode(HttpStatus.CREATED)
    @UseGuards(ProfessionalGuard)
    async createAddress(
        @Req() req: { professionalProfileId: string },
        @Body() body: CreateAddressDto,
    ) {
        return this.addressesService.createAddress(req.professionalProfileId, body);
    }

    /** Atualiza um endereço de atendimento existente. */
    @Patch('me/addresses/:id')
    @UseGuards(ProfessionalGuard)
    async updateAddress(
        @Req() req: { professionalProfileId: string },
        @Param('id') id: string,
        @Body() body: UpdateAddressDto,
    ) {
        return this.addressesService.updateAddress(req.professionalProfileId, id, body);
    }

    /** Remove um endereço de atendimento. */
    @Delete('me/addresses/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async deleteAddress(@Req() req: { professionalProfileId: string }, @Param('id') id: string) {
        await this.addressesService.deleteAddress(req.professionalProfileId, id);
    }

    /**
     * Lista as avaliações recebidas pelo profissional.
     * @param limit Número máximo de resultados (padrão 50, máximo 100).
     */
    @Get('me/reviews')
    @UseGuards(ProfessionalGuard)
    async listMyReviews(
        @Req() req: { professionalProfileId: string },
        @Query('limit') limit?: string,
    ) {
        const take = limit ? Math.min(100, Math.max(1, parseInt(limit, 10))) : 50;
        return this.reviewsService.listMyReviews(req.professionalProfileId, take);
    }

    /** Cria um novo contato no tenant do profissional autenticado. */
    @Post('me/contacts')
    @HttpCode(HttpStatus.CREATED)
    @UseGuards(ProfessionalGuard)
    async createContact(@Req() req: { tenantId: string }, @Body() body: CreateContactDto) {
        return this.contactsService.create(req.tenantId, body);
    }

    /**
     * Lista contatos do tenant com suporte a busca textual, filtros e paginação por cursor.
     * @param search Termo de busca (nome, telefone ou e-mail).
     * @param stage Filtro por estágio do contato.
     * @param tag Filtro por tag.
     * @param limitStr Número máximo de resultados por página (máximo 100).
     * @param cursor ID do último item da página anterior (paginação).
     */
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

    /** Atualiza dados de um contato (stage, tags, bloqueio, nome, e-mail). */
    @Patch('me/contacts/:id')
    @UseGuards(ProfessionalGuard)
    async updateContact(
        @Req() req: { tenantId: string },
        @Param('id') id: string,
        @Body() body: UpdateContactDto,
    ) {
        return this.contactsService.update(req.tenantId, id, body);
    }

    /** Faz soft-delete de um contato do tenant. */
    @Delete('me/contacts/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async deleteContact(@Req() req: { tenantId: string }, @Param('id') id: string) {
        await this.contactsService.delete(req.tenantId, id);
    }

    /** Envia um sinal de automação proativa para um agendamento (ex: confirmar, lembrar). */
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

    /** Retorna as conexões Google Calendar ativas do profissional. */
    @Get('me/google-calendar/connections')
    @UseGuards(ProfessionalGuard)
    async getGoogleCalendarConnections(
        @Req() req: { tenantId: string; professionalProfileId: string },
    ) {
        const conn = await this.googleConnections.findByProfessionalProfileId(
            req.tenantId,
            req.professionalProfileId,
        );
        if (!conn) return { connections: [] };
        return {
            connections: [
                {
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
            ],
        };
    }

    /**
     * Revoga o token OAuth e remove a conexão Google Calendar do profissional.
     * @throws NotFoundException se a conexão não pertencer ao profissional.
     */
    @Delete('me/google-calendar/connections/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async deleteGoogleCalendarConnection(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Param('id') id: string,
    ): Promise<void> {
        const conn = await this.googleConnections.findById(id);
        if (!conn || conn.professionalProfileId !== req.professionalProfileId) {
            throw new NotFoundException('Conexão Google Calendar não encontrada');
        }
        await this.googleOAuth.revokeToken(conn.refreshToken);
        await this.googleConnections.delete(id);
    }

    /** Gera e retorna a URL de autorização OAuth do Google Calendar para o profissional. */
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

    /**
     * Inicia o watch de eventos do Google Calendar para o profissional.
     * @throws NotFoundException se o profissional não tiver conexão Google Calendar ativa.
     */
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
            throw new NotFoundException('Conexão com Google Calendar não encontrada');
        }
        const callbackUrl = `${this.config.get<string>('GOOGLE_WEBHOOK_BASE_URL')}/webhook/google/calendar`;
        await this.googleCalendar.startWatch(connection, callbackUrl);
        return { watchChannelId: connection.watchChannelId };
    }

    /** Gera e retorna a URL de autorização OAuth de email (Gmail ou Outlook) para o profissional. */
    @Get('me/email-integration/auth-url')
    @UseGuards(ProfessionalGuard)
    async getEmailIntegrationAuthUrl(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Query('provider') provider: 'gmail' | 'outlook',
    ): Promise<{ url: string }> {
        const state = Buffer.from(
            JSON.stringify({
                tenantId: req.tenantId,
                professionalProfileId: req.professionalProfileId,
            }),
        ).toString('base64url');

        const url =
            provider === 'gmail'
                ? this.gmailEmailOAuth.getAuthUrl(state)
                : this.outlookEmailOAuth.getAuthUrl(state);

        return { url };
    }

    /** Lista as conexões de email do profissional autenticado. */
    @Get('me/email-integration/connections')
    @UseGuards(ProfessionalGuard)
    async getEmailIntegrationConnections(
        @Req() req: { tenantId: string; professionalProfileId: string },
    ): Promise<Array<{ id: string; provider: string }>> {
        const connections = await this.emailIntegrationRepo.findAllByProfessional(
            req.tenantId,
            req.professionalProfileId,
        );
        return connections.map(c => ({ id: c.id, provider: c.provider }));
    }

    /**
     * Revoga o token OAuth e remove a conexão de email do profissional.
     * @throws NotFoundException se a conexão não pertencer ao profissional.
     */
    @Delete('me/email-integration/connections/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(ProfessionalGuard)
    async deleteEmailIntegrationConnection(
        @Req() req: { tenantId: string; professionalProfileId: string },
        @Param('id') id: string,
    ): Promise<void> {
        const conn = await this.emailIntegrationRepo.findById(id);
        if (!conn || conn.professionalProfileId !== req.professionalProfileId) {
            throw new NotFoundException('Conexão não encontrada');
        }
        if (conn.provider === 'gmail') {
            await this.gmailEmailOAuth.revokeToken(conn.refreshToken);
        }
        await this.emailIntegrationRepo.delete(id);
    }
}
