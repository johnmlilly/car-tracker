import { parseDollarsToCents } from '../shared/money'

export interface TotalMismatch {
  lineSumCents: number
  totalCents: number
}

/**
 * Compares line amounts with the total, both as typed. Null when they match or when
 * there isn't enough valid input to tell.
 */
export function totalMismatch(total: string, amounts: string[]): TotalMismatch | null {
  const totalCents = parseDollarsToCents(total)
  const lines = amounts.filter((a) => a.trim() !== '').map(parseDollarsToCents)
  if (totalCents === null || lines.length === 0) return null
  let lineSumCents = 0
  for (const cents of lines) {
    if (cents === null) return null
    lineSumCents += cents
  }
  return lineSumCents === totalCents ? null : { lineSumCents, totalCents }
}

/** The first record with the same date and total, or null. */
export function findDuplicate<T extends { date: string; totalCents: number }>(
  date: string,
  total: string,
  records: T[],
): T | null {
  const totalCents = parseDollarsToCents(total)
  return records.find((r) => r.date === date && r.totalCents === totalCents) ?? null
}

export interface ReviewValues {
  date: string
  odometer: string
  shop: string
  total: string
  lines: { serviceId: string; description: string; amount: string }[]
}

export const READ_FIELDS = ['date', 'odometer', 'shop', 'total'] as const

export interface ReviewNotes {
  /** Fields the reader left empty that are still empty. */
  missing: Set<(typeof READ_FIELDS)[number]>
  /** The reader found no line items and none have been entered. */
  noLines: boolean
  /** Per current line: read without a matching service and still without one. */
  unmatched: boolean[]
  /** One sentence counting the notes, or null when there are none. */
  summary: string | null
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * What the reader missed and the user hasn't filled in yet. `lines` marks the current
 * lines that were read without a service match.
 */
export function reviewNotes(
  read: ReviewValues,
  current: Omit<ReviewValues, 'lines'> & {
    lines: (ReviewValues['lines'][number] & { readUnmatched: boolean })[]
  },
): ReviewNotes {
  const missing = new Set(READ_FIELDS.filter((f) => read[f] === '' && current[f].trim() === ''))
  const noLines =
    read.lines.length === 0 &&
    current.lines.every((l) => l.serviceId === '' && l.description.trim() === '' && l.amount.trim() === '')
  const unmatched = current.lines.map((l) => l.readUnmatched && l.serviceId === '')

  const lineCount = unmatched.filter(Boolean).length
  const parts = [
    missing.size > 0 && `${plural(missing.size, 'value', 'values')} not found`,
    noLines && 'no line items found',
    lineCount > 0 && `${plural(lineCount, 'line', 'lines')} without a service match`,
  ].filter(Boolean)
  return { missing, noLines, unmatched, summary: parts.length ? `To check: ${parts.join(', ')}.` : null }
}
