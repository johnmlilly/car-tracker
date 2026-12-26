import type { ItemStatus, MileageSummary, RenewalKind, Vehicle } from '../shared/api'
import { formatDate, formatMiles } from '../shared/format'
import { addMonths, daysBetween } from '../shared/schedule'

export { formatDate, formatMiles }

/**
 * Joins the known parts of a date/mileage point, e.g. "Oct 1, 2026 or 71,000 mi"
 * for a due point or "Oct 1, 2025 at 61,000 mi" for a past service. Null when
 * neither part is known. `estimated` marks the miles, e.g. "~61,000 mi".
 */
export function formatPoint(
  date: string | null,
  miles: number | null,
  joiner: 'or' | 'at' = 'or',
  estimated = false,
): string | null {
  const parts = [date && formatDate(date), miles !== null ? `${estimated ? '~' : ''}${formatMiles(miles)}` : null].filter(
    (p): p is string => Boolean(p),
  )
  return parts.length ? parts.join(` ${joiner} `) : null
}

export function formatInterval(miles: number | null, months: number | null): string {
  const parts = [
    miles !== null ? formatMiles(miles) : null,
    months !== null ? `${months} ${months === 1 ? 'month' : 'months'}` : null,
  ].filter((p): p is string => Boolean(p))
  return `Every ${parts.join(' or ')}`
}

function isEstimated(mileage: MileageSummary): boolean {
  return mileage.milesPerDay !== null && mileage.estimate !== mileage.latest.odometer
}

/** Headline for a vehicle's mileage, e.g. "~61,350 mi", with a full and a short source line. */
export function describeMileage(mileage: MileageSummary | null): {
  headline: string
  detail: string | null
  source: string | null
} {
  if (!mileage) return { headline: 'No mileage logged', detail: null, source: null }
  const { latest } = mileage
  if (!isEstimated(mileage)) {
    const logged = `Logged ${formatDate(latest.date)}`
    return { headline: formatMiles(latest.odometer), detail: logged, source: logged }
  }
  return {
    headline: `~${formatMiles(mileage.estimate)}`,
    detail: `Estimated from ${formatMiles(latest.odometer)} on ${formatDate(latest.date)}`,
    source: `Estimated from ${formatDate(latest.date)}`,
  }
}

/** Cents as a dollar input's text, e.g. "49.99"; blank for null. */
export function centsToInput(cents: number | null): string {
  return cents === null ? '' : (cents / 100).toFixed(2)
}

function count(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? '' : 's'}`
}

/** Time since a past date in days, then whole calendar months, e.g. "1 year 2 months ago". */
export function formatTimeSince(date: string, today: string): string {
  const days = daysBetween(date, today)
  if (days <= 0) return 'Today'
  let months = 0
  while (addMonths(date, months + 1) <= today) months++
  if (months === 0) return `${count(days, 'day')} ago`
  const years = Math.floor(months / 12)
  const parts = [years && count(years, 'year'), months % 12 && count(months % 12, 'month')]
  return `${parts.filter(Boolean).join(' ')} ago`
}

/** Miles driven since an odometer reading, e.g. "~4,200 mi"; null when either side is unknown. */
export function formatMilesSince(odometer: number | null, mileage: MileageSummary | null): string | null {
  if (odometer === null || !mileage) return null
  const miles = formatMiles(Math.max(0, mileage.estimate - odometer))
  return isEstimated(mileage) ? `~${miles}` : miles
}

/** Text paired with a status color. */
export function statusLabel(status: ItemStatus, hasLastDone: boolean): string {
  switch (status) {
    case 'ok':
      return 'OK'
    case 'soon':
      return 'Due soon'
    case 'overdue':
      return 'Overdue'
    case 'unknown':
      return hasLastDone ? 'Needs mileage' : 'Not set'
  }
}

export const RENEWAL_LABELS: Record<RenewalKind, string> = {
  registration: 'Registration',
  inspection: 'Inspection',
}

const MONTH_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })

/** An expiration as it appears on the sticker: month and year for inspection, else the full date. */
export function formatExpiration(kind: RenewalKind, expiresOn: string): string {
  return kind === 'inspection'
    ? MONTH_FORMAT.format(new Date(`${expiresOn}T00:00:00Z`))
    : formatDate(expiresOn)
}

export const SCHEDULE_LABELS: Record<Vehicle['scheduleModel'], string> = {
  minder: 'Interval schedule + Maintenance Minder',
  interval: 'Interval schedule',
}
