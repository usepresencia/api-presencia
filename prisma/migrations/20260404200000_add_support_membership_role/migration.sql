-- Migration: add_support_membership_role
-- Adds SUPPORT to MembershipRole enum.
-- SUPPORT is a read-only cross-tenant role automatically granted to platform users
-- (PlatformAccess holders) in every tenant. Tenant ADMINs can also assign it manually.
--
-- NOTE: ALTER TYPE ... ADD VALUE runs outside the default transaction block because
-- PostgreSQL does not allow committing new enum values inside an open transaction
-- when the same transaction references the new value. Since no existing rows are
-- updated here this is safe.

-- AlterEnum
ALTER TYPE "MembershipRole" ADD VALUE 'SUPPORT';
