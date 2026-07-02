import {
    Body,
    Controller,
    Delete,
    Get,
    Param,
    Post,
    Put,
    Query,
    Req,
    UseGuards,
} from '@nestjs/common';
import { ConversationMode } from '@prisma/client';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { ProfessionalGuard } from '@/shared/infrastructure/auth/professional.guard';
import { AssistantProfileService } from '../application/assistant/assistant-profile.service';
import { AssistantProfileDto, CreateAssistantProfileBodyDto } from './dto/assistant-profile.dto';

@Controller('assistant')
@UseGuards(FirebaseAuthGuard, TenantIsolationGuard, TenantEntitlementGuard, ProfessionalGuard)
export class AssistantController {
    constructor(private readonly assistantProfileService: AssistantProfileService) {}

    @Get('profile/default')
    async getDefaultProfile(@Req() req: { tenantId: string }, @Query('mode') mode?: string) {
        const resolvedMode =
            mode === 'internal' ? ConversationMode.internal : ConversationMode.external;
        return this.assistantProfileService.getDefaultProfile(req.tenantId, resolvedMode);
    }

    @Put('profile/default')
    async updateDefaultProfile(
        @Req() req: { tenantId: string },
        @Body() body: Partial<AssistantProfileDto>,
        @Query('mode') mode?: string,
    ) {
        const resolvedMode =
            mode === 'internal' ? ConversationMode.internal : ConversationMode.external;
        return this.assistantProfileService.updateDefaultProfile(req.tenantId, body, resolvedMode);
    }

    @Get('profiles')
    async listProfiles(@Req() req: { tenantId: string }, @Query('mode') mode?: string) {
        const resolvedMode =
            mode === 'internal'
                ? ConversationMode.internal
                : mode === 'external'
                  ? ConversationMode.external
                  : undefined;
        return this.assistantProfileService.listProfiles(req.tenantId, resolvedMode);
    }

    @Post('profile')
    async createProfile(
        @Req() req: { tenantId: string },
        @Body() body: CreateAssistantProfileBodyDto,
    ) {
        return this.assistantProfileService.create(req.tenantId, body.id, body.profile);
    }

    @Get('profile/:id')
    async getProfile(@Req() req: { tenantId: string }, @Param('id') id: string) {
        return this.assistantProfileService.getById(req.tenantId, id);
    }

    @Put('profile/:id')
    async updateProfile(
        @Req() req: { tenantId: string },
        @Param('id') id: string,
        @Body() body: Partial<AssistantProfileDto>,
    ) {
        return this.assistantProfileService.update(req.tenantId, id, body);
    }

    @Delete('profile/:id')
    async deleteProfile(@Req() req: { tenantId: string }, @Param('id') id: string) {
        await this.assistantProfileService.delete(req.tenantId, id);
    }

    @Post('profile/:id/set-default')
    async setDefaultProfile(@Req() req: { tenantId: string }, @Param('id') id: string) {
        return this.assistantProfileService.setDefault(req.tenantId, id);
    }
}
