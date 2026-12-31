import type { RenewalKind } from './api'

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

/** Formats a YYYY-MM-DD string without shifting it through the local timezone. */
export function formatDate(isoDate: string): string {
  return DATE_FORMAT.format(new Date(`${isoDate}T00:00:00Z`))
}

export function formatMiles(miles: number): string {
  return `${miles.toLocaleString('en-US')} mi`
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
