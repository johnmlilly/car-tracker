import { describe, expect, it } from 'vitest'
import { findDuplicate, totalMismatch } from './reviewChecks'

describe('totalMismatch', () => {
  it('compares in cents', () => {
    expect(totalMismatch('0.30', ['0.10', '0.20'])).toBeNull()
    expect(totalMismatch('$1,234.50', ['1000', '234.5'])).toBeNull()
    expect(totalMismatch('95.40', ['50', '40'])).toEqual({ lineSumCents: 9000, totalCents: 9540 })
    expect(totalMismatch('80', ['50', '40'])).toEqual({ lineSumCents: 9000, totalCents: 8000 })
  })

  it('counts blank line amounts as zero', () => {
    expect(totalMismatch('50', ['50', '', ' '])).toBeNull()
    expect(totalMismatch('60', ['50', ''])).toEqual({ lineSumCents: 5000, totalCents: 6000 })
  })

  it.each([
    ['a blank total', '', ['50']],
    ['an invalid total', 'abc', ['50']],
    ['no line amounts', '50', ['', '']],
    ['an invalid line amount', '50', ['20', '1.234']],
  ])('stays silent with %s', (_, total, amounts) => {
    expect(totalMismatch(total, amounts)).toBeNull()
  })

  it('warns when the total is zero but a line is not', () => {
    expect(totalMismatch('0', ['5'])).toEqual({ lineSumCents: 500, totalCents: 0 })
  })
})

describe('findDuplicate', () => {
  const records = [
    { id: 3, date: '2026-11-10', totalCents: 12_500 },
    { id: 2, date: '2026-11-10', totalCents: 12_500 },
    { id: 1, date: '2026-05-01', totalCents: 0 },
  ]

  it('returns the first record with the same date and total', () => {
    expect(findDuplicate('2026-11-10', '125.00', records)).toBe(records[0])
    expect(findDuplicate('2026-05-01', '0', records)).toBe(records[2])
  })

  it('needs both the date and the total to match', () => {
    expect(findDuplicate('2026-11-11', '125', records)).toBeNull()
    expect(findDuplicate('2026-11-10', '125.01', records)).toBeNull()
  })

  it('stays silent without a valid total', () => {
    expect(findDuplicate('2026-05-01', '', records)).toBeNull()
    expect(findDuplicate('2026-05-01', 'abc', records)).toBeNull()
  })
})
