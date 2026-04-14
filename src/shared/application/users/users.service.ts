/**
 * Usuário autenticado: perfil (GET/PATCH /users/me), endereços, preferências de notificação.
 * @module shared/application/users
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { UserProfileDto } from '@/shared/presentation/common/dto/user.dto';
import type { UpdateUserDto } from '@/shared/presentation/common/dto/update-user.dto';
import { AuthService } from '@/shared/application/auth/auth.service';

@Injectable()
export class UsersService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly auth: AuthService,
    ) {}

    async getMe(userId: string): Promise<UserProfileDto> {
        const user = await this.prisma.user.findUniqueOrThrow({
            where: { id: userId },
        });
        type UserRow = Parameters<AuthService['toUserProfile']>[0];
        return this.auth.toUserProfile(user as UserRow);
    }

    async updateProfile(userId: string, data: UpdateUserDto): Promise<UserProfileDto> {
        const user = await this.prisma.user.update({
            where: { id: userId },
            data,
        });

        // Propagate avatar to professional profiles that still have no photo
        if (data.avatarUrl) {
            await this.prisma.professionalProfile.updateMany({
                where: { userId, photoUrl: null },
                data: { photoUrl: data.avatarUrl },
            });
        }

        type UserRow = Parameters<AuthService['toUserProfile']>[0];
        return this.auth.toUserProfile(user as UserRow);
    }

    /**
     * Get addresses of the user's professional profile(s).
     * Returns empty array if user has no professional profile.
     */
    async getAddresses(userId: string) {
        return this.prisma.address.findMany({
            where: { professionalProfile: { userId } },
            orderBy: { isPrimary: 'desc' },
        });
    }
}
