import { describe, expect, it } from 'vitest'
import type { RenewalKind } from './api'
import { buildRenewalViews, monthEnd, nextExpiration, renewalStatus, renewalUsed } from './renewals'
import { countAttention } from './schedule'

const TODAY = '2026-12-01'
const entry = (id: number, kind: RenewalKind, expiresOn: string) => ({
  id,
  kind,
  expiresOn,
  costCents: null,
  hasFile: false,
})

describe('renewalStatus', () => {
  it.each([
    ['registration', '2026-11-30', 'overdue'],
    ['registration', '2026-12-01', 'soon'],
    ['registration', '2027-01-30', 'soon'],
    ['registration', '2027-01-31', 'ok'],
    ['inspection', '2026-11-30', 'overdue'],
    ['inspection', '2026-12-01', 'soon'],
    ['inspection', '2026-12-31', 'soon'],
    ['inspection', '2027-01-01', 'ok'],
  ] as const)('%s expiring %s is %s', (kind, expiresOn, status) => {
    expect(renewalStatus(kind, expiresOn, TODAY)).toBe(status)
  })
})

describe('monthEnd', () => {
  it.each([
    ['2027-06', '2027-06-30'],
    ['2027-12', '2027-12-31'],
    ['2027-02', '2027-02-28'],
    ['2028-02', '2028-02-29'],
    ['2027-13', null],
    ['2027-00', null],
    ['2027-6', null],
    ['2027-06-15', null],
    ['', null],
  ])('%s ends %s', (month, end) => {
    expect(monthEnd(month)).toBe(end)
  })
})

describe('buildRenewalViews', () => {
  it('always returns both kinds, unset without entries', () => {
    expect(buildRenewalViews([], TODAY)).toEqual([
      { kind: 'registration', status: 'unknown', current: null, history: [] },
      { kind: 'inspection', status: 'unknown', current: null, history: [] },
    ])
  })

  it('takes the latest date as current whatever the entry order', () => {
    const [registration, inspection] = buildRenewalViews(
      [
        entry(1, 'registration', '2025-06-14'),
        entry(3, 'registration', '2027-06-14'),
        entry(2, 'registration', '2026-06-14'),
        entry(4, 'inspection', '2026-10-31'),
      ],
      TODAY,
    )
    expect(registration.current?.id).toBe(3)
    expect(registration.status).toBe('ok')
    expect(registration.history.map((e) => e.id)).toEqual([2, 1])
    expect(inspection.status).toBe('overdue')
  })
})

describe('renewalUsed', () => {
  it.each([
    ['2028-01-31', 0],
    ['2027-12-25', 0],
    ['2026-12-25', 1],
    ['2026-10-31', 1],
  ])('fills over the year before %s', (expiresOn, used) => {
    expect(renewalUsed(expiresOn, '2026-12-25')).toBe(used)
  })

  it('is mostly full with a month left', () => {
    expect(renewalUsed('2027-01-31', '2026-12-25')).toBeCloseTo(0.9, 2)
  })
})

describe('nextExpiration', () => {
  const next = (...entries: ReturnType<typeof entry>[]) => nextExpiration(buildRenewalViews(entries, TODAY))

  it('is the earliest current date, including overdue ones', () => {
    expect(next()).toBeNull()
    expect(next(entry(1, 'registration', '2027-06-14'), entry(2, 'inspection', '2026-10-31'))).toEqual({
      kind: 'inspection',
      expiresOn: '2026-10-31',
      status: 'overdue',
    })
  })

  it('ignores past entries and gives ties to registration', () => {
    expect(
      next(
        entry(1, 'inspection', '2026-06-30'),
        entry(2, 'inspection', '2027-06-30'),
        entry(3, 'registration', '2027-06-30'),
      )?.kind,
    ).toBe('registration')
  })
})

describe('countAttention', () => {
  it('counts soon and overdue only', () => {
    expect(countAttention(['ok', 'soon', 'overdue', 'unknown', 'overdue'])).toEqual({ soon: 1, overdue: 2 })
    expect(countAttention([])).toEqual({ soon: 0, overdue: 0 })
  })
})
