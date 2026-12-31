import type { ItemStatus, RenewalView, VehicleDetailResponse } from '../../shared/api'
import { describeCountdown, type GridEntry } from '../../shared/scheduleView'
import { formatExpiration, statusLabel } from '../../src/format'

/** Detail with its status in words, so color never carries it alone. */
export function withStatus(status: ItemStatus, detail: string): string {
  return status === 'overdue' && detail.endsWith('overdue')
    ? detail
    : `${statusLabel(status, true)}, ${detail}`
}

/** A service's status line, e.g. "Due soon, 800 mi left" or "Overdue, Minder B1". */
export function describeEntry(entry: GridEntry): string {
  const { status } = entry.item
  const minder = entry.kind === 'minder' ? entry.item.since : entry.item.minderSince
  if (minder) return withStatus(status, `Minder ${minder.code}`)
  if (entry.kind === 'item' && entry.countdown) {
    const { value, unit } = describeCountdown(entry.countdown)
    return withStatus(status, `${value} ${unit}`)
  }
  const { lastDoneDate = null, lastDoneOdometer = null } = entry.kind === 'item' ? entry.item : {}
  return statusLabel(status, lastDoneDate !== null || lastDoneOdometer !== null)
}

/** A renewal's status line, e.g. "Due soon, expires Jan 2027"; "Not set" without a date. */
export function describeRenewal({ kind, status, current }: RenewalView): string {
  if (!current) return 'Not set'
  const verb = status === 'overdue' ? 'expired' : 'expires'
  return withStatus(status, `${verb} ${formatExpiration(kind, current.expiresOn)}`)
}

/** The line for a car with nothing soon or overdue. */
export function describeQuiet({ items, dueItems, renewals }: VehicleDetailResponse): string {
  const untracked = [...items, ...dueItems, ...renewals].every((i) => i.status === 'unknown')
  return untracked ? 'Nothing tracked yet' : 'Nothing due'
}
