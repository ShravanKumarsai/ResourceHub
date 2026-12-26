// A return supersedes an unverified checkout. Receipt can still be
// acknowledged without backdating the missing collection inspection.
export const PENDING_REVIEW = 'and(checked_in_at.is.null,checkout_verified_at.is.null),and(checked_in_at.not.is.null,return_confirmed_at.is.null)'

export type InspectionPhase = 'checkout' | 'return'
