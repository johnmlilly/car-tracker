import { describe, expect, it } from 'vitest'
import { centsToInput, describeMileage, formatExpiration, formatInterval, formatMilesSince, formatPoint, formatTimeSince } from './format'

describe('format', () => {
  it('joins known parts of a due point', () => {
    expect(formatPoint('2027-08-01', 71000)).toBe('Aug 1, 2027 or 71,000 mi')
    expect(formatPoint(null, 71000)).toBe('71,000 mi')
    expect(formatPoint(null, null)).toBeNull()
    expect(formatPoint('2024-09-15', 58000, 'at')).toBe('Sep 15, 2024 at 58,000 mi')
  })
  it('marks estimated miles in a point', () => {
    expect(formatPoint('2024-09-15', 58000, 'at', true)).toBe('Sep 15, 2024 at ~58,000 mi')
    expect(formatPoint('2024-09-15', null, 'at', true)).toBe('Sep 15, 2024')
  })
  it('prefills dollar inputs', () => {
    expect(centsToInput(8999)).toBe('89.99')
    expect(centsToInput(500)).toBe('5.00')
    expect(centsToInput(0)).toBe('0.00')
    expect(centsToInput(null)).toBe('')
  })
  it('shows inspection by month and registration by day', () => {
    expect(formatExpiration('inspection', '2027-06-30')).toBe('Jun 2027')
    expect(formatExpiration('registration', '2027-06-14')).toBe('Jun 14, 2027')
  })
  it('describes intervals', () => {
    expect(formatInterval(10000, 12)).toBe('Every 10,000 mi or 12 months')
    expect(formatInterval(120000, null)).toBe('Every 120,000 mi')
    expect(formatInterval(null, 1)).toBe('Every 1 month')
  })
  it('describes mileage', () => {
    const latest = { date: '2026-10-15', odometer: 60200 }
    expect(describeMileage(null)).toEqual({ headline: 'No mileage logged', detail: null, source: null })
    expect(describeMileage({ estimate: 60200, latest, milesPerDay: null })).toEqual({
      headline: '60,200 mi',
      detail: 'Logged Oct 15, 2026',
      source: 'Logged Oct 15, 2026',
    })
    expect(describeMileage({ estimate: 60200, latest, milesPerDay: 0 })).toEqual({
      headline: '60,200 mi',
      detail: 'Logged Oct 15, 2026',
      source: 'Logged Oct 15, 2026',
    })
    expect(describeMileage({ estimate: 61350, latest, milesPerDay: 50 })).toEqual({
      headline: '~61,350 mi',
      detail: 'Estimated from 60,200 mi on Oct 15, 2026',
      source: 'Estimated from Oct 15, 2026',
    })
  })
})

describe('formatTimeSince', () => {
  it.each([
    ['2026-12-22', 'Today'],
    ['2026-12-21', '1 day ago'],
    ['2026-12-10', '12 days ago'],
    ['2026-11-23', '29 days ago'],
    ['2026-11-22', '1 month ago'],
    ['2026-07-20', '5 months ago'],
    ['2025-12-23', '11 months ago'],
    ['2025-12-22', '1 year ago'],
    ['2025-10-22', '1 year 2 months ago'],
    ['2023-11-01', '3 years 1 month ago'],
  ])('describes %s', (date, expected) => {
    expect(formatTimeSince(date, '2026-12-22')).toBe(expected)
  })

  it('counts a month from the end of a longer month', () => {
    expect(formatTimeSince('2026-01-31', '2026-02-27')).toBe('27 days ago')
    expect(formatTimeSince('2026-01-31', '2026-02-28')).toBe('1 month ago')
  })
})

describe('formatMilesSince', () => {
  const latest = { date: '2026-10-15', odometer: 60200 }
  const logged = { estimate: 60200, latest, milesPerDay: null }
  const estimated = { estimate: 61350, latest, milesPerDay: 50 }

  it('marks estimates and never goes below zero', () => {
    expect(formatMilesSince(56000, logged)).toBe('4,200 mi')
    expect(formatMilesSince(56000, estimated)).toBe('~5,350 mi')
    expect(formatMilesSince(61000, logged)).toBe('0 mi')
  })

  it('is null when either mileage is unknown', () => {
    expect(formatMilesSince(null, logged)).toBeNull()
    expect(formatMilesSince(56000, null)).toBeNull()
  })
})
