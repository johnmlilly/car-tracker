import type { ItemStatus, RenewalEntry, RenewalKind, RenewalView, Vehicle } from './api'
import { daysBetween, isIsoDate } from './schedule'

/** Display order, and the order that breaks ties for the next expiration. */
export const RENEWAL_KINDS = ['registration', 'inspection'] as const satisfies RenewalKind[]

const SOON_DAYS: Record<RenewalKind, number> = { registration: 60, inspection: 30 }

/** The expiration day itself still counts as valid. */
export function renewalStatus(kind: RenewalKind, expiresOn: string, today: string): ItemStatus {
  const daysLeft = daysBetween(today, expiresOn)
  if (daysLeft < 0) return 'overdue'
  return daysLeft <= SOON_DAYS[kind] ? 'soon' : 'ok'
}

/** How much of the year before an expiration has passed, 0 to 1; 1 once it's past. */
export function renewalUsed(expiresOn: string, today: string): number {
  return Math.min(1, Math.max(0, 1 - daysBetween(today, expiresOn) / 365))
}

/** Last day of a YYYY-MM month, or null when it isn't a real month. */
export function monthEnd(month: string): string | null {
  if (!isIsoDate(`${month}-01`)) return null
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/** One view per kind from a vehicle's entries, in any order; the latest date is current. */
export function buildRenewalViews(
  entries: (RenewalEntry & { kind: RenewalKind })[],
  today: string,
): RenewalView[] {
  return RENEWAL_KINDS.map((kind) => {
    const [current = null, ...history] = entries
      .filter((e) => e.kind === kind)
      .sort((a, b) => b.expiresOn.localeCompare(a.expiresOn))
      .map(({ id, expiresOn, costCents, hasFile }) => ({ id, expiresOn, costCents, hasFile }))
    return {
      kind,
      status: current ? renewalStatus(kind, current.expiresOn, today) : 'unknown',
      current,
      history,
    }
  })
}

/** The earliest current date, overdue ones included. */
export function nextExpiration(views: RenewalView[]): Vehicle['nextExpiration'] {
  let next: Vehicle['nextExpiration'] = null
  for (const { kind, status, current } of views) {
    if (current && (next === null || current.expiresOn < next.expiresOn)) {
      next = { kind, expiresOn: current.expiresOn, status }
    }
  }
  return next
}
