import { MAX_CENTS } from '../shared/money'

export const AMOUNT_MESSAGE = 'Enter an amount from $0 to $99,999.99.'

/** Integer cents, `null` for null/absent, `undefined` when invalid. */
export function parseCents(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_CENTS) {
    return undefined
  }
  return value
}

export const MAX_ODOMETER = 999_999

export const MILES_MESSAGE = `Enter whole miles from 0 to ${MAX_ODOMETER.toLocaleString('en-US')}.`

/**
 * Odometer miles from a JSON value: the integer when valid, `null` when the
 * value is null or absent, `undefined` when invalid. Callers decide whether
 * null is allowed.
 */
export function parseMiles(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_ODOMETER) {
    return undefined
  }
  return value
}
