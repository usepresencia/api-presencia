import { z } from 'zod';

export const createTenantSchema = z.object({
    name: z.string().min(3, 'Tenant name must be at least 3 characters long'),
    slug: z
        .string()
        .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens')
        .optional(),
});

export type CreateTenantDto = z.infer<typeof createTenantSchema>;
