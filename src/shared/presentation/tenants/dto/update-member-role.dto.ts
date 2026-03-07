import { IsEnum, IsNotEmpty } from 'class-validator';
import { MembershipRole } from '@prisma/client';

export class UpdateMemberRoleDto {
    @IsEnum(MembershipRole as object, { message: 'Invalid membership role' })
    @IsNotEmpty()
    role!: MembershipRole;
}
