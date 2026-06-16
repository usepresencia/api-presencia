import { PlatformRole } from '@prisma/client';
import { z } from 'zod';

export const platformRoleSchema = z.nativeEnum(PlatformRole);
