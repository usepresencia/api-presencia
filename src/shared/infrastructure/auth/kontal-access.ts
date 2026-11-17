/** Indica se as claims do token dão acesso a alguma empresa do Kontal (claim `kontalMemberships`). */
export function hasKontalAccess(claims: Record<string, unknown>): boolean {
    const memberships = claims['kontalMemberships'];
    return Array.isArray(memberships) && memberships.length > 0;
}
