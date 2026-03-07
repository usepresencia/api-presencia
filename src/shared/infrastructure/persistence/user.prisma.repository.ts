import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

/**
 * Repository for Firebase-authenticated users.
 */
@Injectable()
export class UserPrismaRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findById(id: string) {
        return this.prisma.user.findUnique({
            where: { id },
        });
    }

    async findByFirebaseUid(firebaseUid: string) {
        return this.prisma.user.findUnique({
            where: { firebaseUid },
        });
    }

    async findByEmail(email: string) {
        return this.prisma.user.findUnique({
            where: { email: email.trim().toLowerCase() },
        });
    }

    async create(data: {
        firebaseUid: string;
        name: string;
        email: string;
        avatarUrl?: string | null;
        phone?: string | null;
    }) {
        return this.prisma.user.create({
            data: {
                firebaseUid: data.firebaseUid,
                name: data.name,
                email: data.email,
                avatarUrl: data.avatarUrl,
                phone: data.phone,
            },
        });
    }

    async update(
        id: string,
        data: {
            name?: string;
            avatarUrl?: string | null;
            phone?: string | null;
        },
    ) {
        return this.prisma.user.update({
            where: { id },
            data,
        });
    }
}
