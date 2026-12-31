import { describe, expect, it } from 'vitest'
import { findDuplicate, reviewNotes, totalMismatch, type ReviewValues } from './reviewChecks'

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

describe('reviewNotes', () => {
  const line = { serviceId: '4', description: 'Oil change', amount: '50.00' }
  const full: ReviewValues = {
    date: '2026-11-10',
    odometer: '41250',
    shop: 'Lake Ridge',
    total: '50.00',
    lines: [line],
  }
  const shown = (values: ReviewValues, readUnmatched = false) => ({
    ...values,
    lines: values.lines.map((l) => ({ ...l, readUnmatched })),
  })

  it('has nothing to say when everything was read, even if a value is cleared later', () => {
    expect(reviewNotes(full, shown(full)).summary).toBeNull()
    expect(reviewNotes(full, shown({ ...full, shop: '' })).summary).toBeNull()
  })

  it.each(['date', 'odometer', 'shop', 'total'] as const)('notes a missing %s until it is filled', (field) => {
    const read = { ...full, [field]: '' }
    const notes = reviewNotes(read, shown({ ...read, [field]: ' ' }))
    expect([...notes.missing]).toEqual([field])
    expect(notes.summary).toBe('To check: 1 value not found.')
    expect(reviewNotes(read, shown(full)).summary).toBeNull()
  })

  it('notes a line read without a match until a service is picked', () => {
    const other = { ...full, lines: [{ ...line, serviceId: '' }] }
    expect(reviewNotes(other, shown(other, true))).toMatchObject({
      unmatched: [true],
      summary: 'To check: 1 line without a service match.',
    })
    expect(reviewNotes(other, shown(full, true)).unmatched).toEqual([false])
  })

  it('leaves lines the user added alone', () => {
    const added = { ...full, lines: [line, { ...line, serviceId: '' }] }
    expect(reviewNotes(full, shown(added)).unmatched).toEqual([false, false])
  })

  it('notes a receipt with no lines until one is started', () => {
    const none = { ...full, lines: [] }
    const blank = { serviceId: '', description: '', amount: '' }
    expect(reviewNotes(none, shown({ ...full, lines: [blank] }))).toMatchObject({
      noLines: true,
      summary: 'To check: no line items found.',
    })
    expect(reviewNotes(none, shown({ ...full, lines: [{ ...blank, amount: '5' }] })).noLines).toBe(false)
  })

  it('counts everything in one sentence', () => {
    const read = { ...full, date: '', shop: '', lines: [{ ...line, serviceId: '' }, { ...line, serviceId: '' }] }
    expect(reviewNotes(read, shown(read, true)).summary).toBe(
      'To check: 2 values not found, 2 lines without a service match.',
    )
  })
})
