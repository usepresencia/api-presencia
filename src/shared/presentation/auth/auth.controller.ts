/**
 * Rotas de autenticação: session, me, refresh.
 * @module shared/presentation/auth
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthService } from '@/shared/application/auth/auth.service';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { CurrentUser } from '@/shared/infrastructure/auth/current-user.decorator';

@Controller('auth')
export class AuthController {
    constructor(private readonly auth: AuthService) {}

    /**
     * Create or update user session and return bootstrap data.
     * This is the primary endpoint for mobile authentication.
     * Requires Firebase Auth token in Authorization header.
     */
    @Post('session')
    @UseGuards(FirebaseAuthGuard)
    async createSession(
        @CurrentUser()
        user: {
            userId: string;
            firebaseUid: string;
            email?: string | null;
            name?: string | null;
            avatarUrl?: string | null;
            phone?: string | null;
            isFounder?: boolean;
        },
    ) {
        return this.auth.createSession(user);
    }

    /**
     * Get current user profile.
     * Requires Firebase Auth token in Authorization header.
     */
    @Get('me')
    @UseGuards(FirebaseAuthGuard)
    async getProfile(
        @CurrentUser()
        user: {
            userId: string;
            firebaseUid: string;
            email?: string | null;
            name?: string | null;
        },
    ) {
        return {
            id: user.userId,
            firebaseUid: user.firebaseUid,
            email: user.email,
            name: user.name,
        };
    }

    /**
     * Get user's tenants (memberships).
     */
    @Get('tenants')
    @UseGuards(FirebaseAuthGuard)
    async getTenants(@CurrentUser() user: { userId: string }) {
        const memberships = await this.auth.getUserMemberships(user.userId);
        return memberships.map(m => ({
            tenantId: m.tenantId,
            tenantName: m.tenant.name,
            tenantSlug: m.tenant.slug,
            role: m.role,
            isActive: m.isActive,
            joinedAt: m.joinedAt,
        }));
    }
}
