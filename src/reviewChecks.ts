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
