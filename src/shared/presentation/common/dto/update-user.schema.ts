import { z } from 'zod';

const e164 = /^\+?[1-9]\d{1,14}$/;

export const updateUserSchema = z.object({
    name: z.string().optional(),
    phone: z.string().regex(e164, 'Phone number must be in E.164 format').optional(),
    avatarUrl: z.string().url('Avatar URL must be a valid URL').optional(),
});

export type UpdateUserDto = z.infer<typeof updateUserSchema>;
