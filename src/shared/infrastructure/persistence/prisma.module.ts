import { Global, Module } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { UserPrismaRepository } from '@/shared/infrastructure/persistence/user.prisma.repository';

export const USER_REPOSITORY = Symbol('IUserRepository');

@Global()
@Module({
    providers: [PrismaService, { provide: USER_REPOSITORY, useClass: UserPrismaRepository }],
    exports: [PrismaService, USER_REPOSITORY],
})
export class PrismaModule {}
