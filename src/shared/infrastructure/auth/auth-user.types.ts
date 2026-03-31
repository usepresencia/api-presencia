import type { MembershipRole, PlatformRole } from '@prisma/client';

/**
 * Minimal membership shape attached to the authenticated user (active memberships with tenant).
 */
export interface SessionUserMembership {
    tenantId: string;
    userId: string;
    role: MembershipRole;
    isActive: boolean;
    tenant: { id: string; name: string; slug: string | null };
}

/**
 * Global identity of the authenticated user — invariant across tenants.
 * Populated by FirebaseAuthStrategy and set as request.user.
 *
 * Use `isPlatformUser` to narrow:
 *   - true  → platformRole is defined (SUPPORT | ADMIN)
 *   - false → normal tenant user, no platform access
 */
export type SessionUser =
    | {
          isPlatformUser: false;
          userId: string;
          firebaseUid: string;
          email: string;
          name: string;
          avatarUrl: string | null;
          phone: string | null;
          isFounder: boolean;
          activationCompleted: boolean;
          memberships: SessionUserMembership[];
          platformRole?: undefined;
      }
    | {
          isPlatformUser: true;
          userId: string;
          firebaseUid: string;
          email: string;
          name: string;
          avatarUrl: string | null;
          phone: string | null;
          isFounder: boolean;
          activationCompleted: boolean;
          memberships: SessionUserMembership[];
          platformRole: PlatformRole;
      };

/**
 * Tenant-scoped context resolved per-request by TenantIsolationGuard.
 * Set as request.tenantCtx.
 *
 * membershipRole is always a MembershipRole — never a PlatformRole.
 * For platform users accessing their own tenant: real membership role.
 * For platform users accessing foreign tenants: ADMIN by convention.
 */
export interface ResolvedTenantCtx {
    tenantId: string;
    membershipRole: MembershipRole;
}

/** Re-export for use in guards and controllers. */
export type { PlatformRole, MembershipRole };

// ---------------------------------------------------------------------------
// Legacy aliases — kept for gradual migration, prefer SessionUser going forward
// ---------------------------------------------------------------------------
/** @deprecated Use SessionUser instead */
export type AuthenticatedUser = SessionUser;
/** @deprecated Use SessionUserMembership instead */
export type AuthenticatedUserMembership = SessionUserMembership;
