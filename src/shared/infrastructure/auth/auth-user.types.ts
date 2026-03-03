import type { PlatformRole } from '@prisma/client';

/**
 * Minimal membership shape attached to the authenticated user (active memberships with tenant).
 */
export interface AuthenticatedUserMembership {
    tenantId: string;
    userId: string;
    role: string;
    isActive: boolean;
    tenant: { id: string; name: string; slug: string | null };
}

/** Base fields present for every authenticated user. */
export interface AuthenticatedUserBase {
    userId: string;
    firebaseUid: string;
    email: string;
    name: string;
    avatarUrl: string | null;
    phone: string | null;
    isFounder: boolean;
    memberships: AuthenticatedUserMembership[];
}

/**
 * Authenticated user without platform access (normal tenant user).
 * TypeScript narrows when isPlatformUser is false.
 */
export interface AuthenticatedUserTenant extends AuthenticatedUserBase {
    isPlatformUser: false;
    platformRole?: undefined;
}

/**
 * Authenticated user with platform access (SUPPORT or ADMIN).
 * TypeScript narrows when isPlatformUser is true; platformRole is defined.
 */
export interface AuthenticatedUserPlatform extends AuthenticatedUserBase {
    isPlatformUser: true;
    platformRole: PlatformRole;
}

/**
 * Discriminated union for request.user after Firebase auth.
 * Use isPlatformUser to narrow to AuthenticatedUserPlatform (platformRole defined) or AuthenticatedUserTenant.
 */
export type AuthenticatedUser = AuthenticatedUserTenant | AuthenticatedUserPlatform;

/** Re-export for use in guards and controllers. */
export type { PlatformRole };
