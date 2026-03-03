/**
 * Rotas do app cliente: profissionais, agendamentos, favoritos, notificações, reviews.
 * @module client/presentation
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
    Query,
    UseGuards,
} from '@nestjs/common';
import { AppointmentStatus } from '@prisma/client';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantContext } from '@/shared/infrastructure/auth/tenant-context.decorator';
import { CurrentUser } from '@/shared/infrastructure/auth/current-user.decorator';
import { ProfessionalsService } from '@/client/application/professionals/professionals.service';
import { AppointmentsService } from '@/client/application/appointments/appointments.service';
import { ReviewsService } from '@/client/application/reviews/reviews.service';
import { FavoritesService } from '@/client/application/favorites/favorites.service';
import { NotificationsService } from '@/client/application/notifications/notifications.service';
import { CreateAppointmentsDto } from '@/client/presentation/dto/create-appointments.dto';
import { CreateReviewDto } from '@/client/presentation/dto/create-review.dto';
import { NearbyProfessionalsDto } from '@/client/presentation/dto/nearby-professionals.dto';
import { SearchProfessionalsDto } from '@/client/presentation/dto/search-professionals.dto';
import { CancelAppointmentDto } from '@/shared/presentation/common/dto/cancel-appointment.dto';

@Controller()
@UseGuards(FirebaseAuthGuard)
export class ClientController {
    constructor(
        private readonly professionals: ProfessionalsService,
        private readonly appointments: AppointmentsService,
        private readonly reviews: ReviewsService,
        private readonly favorites: FavoritesService,
        private readonly notifications: NotificationsService,
    ) {}

    @Get('professionals/recommended')
    @UseGuards(TenantIsolationGuard)
    async getRecommended(
        @TenantContext() ctx: { tenantId: string },
        @CurrentUser() user: { userId: string },
        @Query('limit') limit?: string,
    ) {
        return this.professionals.getRecommended(
            ctx.tenantId,
            user.userId,
            limit ? parseInt(limit) : 10,
        );
    }

    @Get('professionals/role-titles')
    @UseGuards(TenantIsolationGuard)
    getRoleTitles(@TenantContext() ctx: { tenantId: string }) {
        return this.professionals.getRoleTitles(ctx.tenantId);
    }

    @Get('professionals/nearby')
    @UseGuards(TenantIsolationGuard)
    getNearby(
        @TenantContext() ctx: { tenantId: string },
        @CurrentUser() user: { userId: string },
        @Query() query: NearbyProfessionalsDto,
    ) {
        return this.professionals.getNearby(
            ctx.tenantId,
            user.userId,
            query.lat,
            query.lng,
            query.radius || 10,
            query.limit || 10,
        );
    }

    @Get('professionals/search')
    @UseGuards(TenantIsolationGuard)
    async search(
        @TenantContext() ctx: { tenantId: string },
        @CurrentUser() user: { userId: string },
        @Query() query: SearchProfessionalsDto,
    ) {
        return this.professionals.search(ctx.tenantId, user.userId, {
            roleTitle: query.roleTitle,
            displayName: query.displayName,
            isHomeService: query.isHomeService,
            isInPerson: query.isInPerson,
        });
    }

    @Get('professionals/:id/slots')
    @UseGuards(TenantIsolationGuard)
    async getProfessionalSlots(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
        @Query('date') date: string,
        @Query('serviceId') serviceId?: string,
    ) {
        if (!date) throw new BadRequestException('Query date (YYYY-MM-DD) é obrigatória');
        return this.professionals.getAvailableSlots(ctx.tenantId, id, date, serviceId);
    }

    @Get('professionals/:id')
    @UseGuards(TenantIsolationGuard)
    async getProfessionalById(@Param('id') id: string, @CurrentUser() user: { userId: string }) {
        const profile = await this.professionals.getById(id, user.userId);
        if (!profile) throw new NotFoundException('Profissional não encontrado');
        return profile;
    }

    @Get('appointments/next')
    @UseGuards(TenantIsolationGuard)
    getNextAppointment(
        @TenantContext() ctx: { tenantId: string },
        @CurrentUser() user: { userId: string },
    ) {
        return this.appointments.getNext(ctx.tenantId, user.userId);
    }

    @Post('appointments')
    @UseGuards(TenantIsolationGuard)
    @HttpCode(HttpStatus.CREATED)
    async createAppointments(
        @TenantContext() ctx: { tenantId: string },
        @CurrentUser() user: { userId: string },
        @Body() body: CreateAppointmentsDto,
    ) {
        return this.appointments.create(ctx.tenantId, user.userId, body.items);
    }

    @Get('appointments')
    @UseGuards(TenantIsolationGuard)
    listAppointments(
        @TenantContext() ctx: { tenantId: string },
        @CurrentUser() user: { userId: string },
        @Query('status', new ParseEnumPipe(AppointmentStatus, { optional: true }))
        status?: AppointmentStatus,
    ) {
        const s = status ?? AppointmentStatus.confirmed;
        return this.appointments.listByStatus(ctx.tenantId, user.userId, s);
    }

    @Post('appointments/:id/cancel')
    @UseGuards(TenantIsolationGuard)
    @HttpCode(HttpStatus.NO_CONTENT)
    async cancelAppointment(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
        @CurrentUser() user: { userId: string },
        @Body() body: CancelAppointmentDto,
    ) {
        await this.appointments.cancel(ctx.tenantId, id, user.userId, body?.reason);
    }

    @Get('appointments/:id')
    @UseGuards(TenantIsolationGuard)
    async getAppointmentById(
        @TenantContext() ctx: { tenantId: string },
        @Param('id') id: string,
        @CurrentUser() user: { userId: string },
    ) {
        const details = await this.appointments.getById(ctx.tenantId, id, user.userId);
        if (!details) throw new NotFoundException('Agendamento não encontrado');
        return details;
    }

    @Post('appointments/:appointmentId/reviews')
    @UseGuards(TenantIsolationGuard)
    async createReview(
        @TenantContext() ctx: { tenantId: string },
        @Param('appointmentId') appointmentId: string,
        @CurrentUser() user: { userId: string },
        @Body() dto: CreateReviewDto,
    ) {
        return this.reviews.create(
            ctx.tenantId,
            appointmentId,
            user.userId,
            dto.professionalProfileId,
            dto.rating,
            dto.comment,
        );
    }

    @Post('reviews/:reviewId/like')
    @UseGuards(TenantIsolationGuard)
    async likeReview(@Param('reviewId') reviewId: string) {
        return this.reviews.like(reviewId);
    }

    @Get('users/me/favorites')
    listFavorites(@CurrentUser() user: { userId: string }) {
        return this.favorites.list(user.userId);
    }

    @Post('users/me/favorites/:professionalProfileId')
    @HttpCode(HttpStatus.CREATED)
    async addFavorite(
        @CurrentUser() user: { userId: string },
        @Param('professionalProfileId') professionalProfileId: string,
    ) {
        await this.favorites.add(user.userId, professionalProfileId);
    }

    @Delete('users/me/favorites/:professionalProfileId')
    @HttpCode(HttpStatus.NO_CONTENT)
    async removeFavorite(
        @CurrentUser() user: { userId: string },
        @Param('professionalProfileId') professionalProfileId: string,
    ) {
        await this.favorites.remove(user.userId, professionalProfileId);
    }

    @Get('users/me/notifications')
    listNotifications(@CurrentUser() user: { userId: string }) {
        return this.notifications.list('', user.userId);
    }

    @Patch('users/me/notifications/:id/read')
    @HttpCode(HttpStatus.NO_CONTENT)
    markNotificationAsRead(@CurrentUser() user: { userId: string }, @Param('id') id: string) {
        return this.notifications.markAsRead(user.userId, id);
    }
}
