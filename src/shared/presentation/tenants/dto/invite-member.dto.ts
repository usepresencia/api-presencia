import { IsEmail, IsEnum, IsNotEmpty } from 'class-validator';
import { MembershipRole } from '@prisma/client';

export class InviteMemberDto {
    @IsEmail({}, { message: 'Invalid email address' })
    @IsNotEmpty()
    email!: string;

    @IsEnum(MembershipRole as object, { message: 'Invalid membership role' })
    @IsNotEmpty()
    role!: MembershipRole;
}
