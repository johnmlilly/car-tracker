import { describe, expect, it } from 'vitest'
import type { ScheduleItemView, VehicleDetailResponse } from '../../shared/api'
import type { Countdown } from '../../shared/scheduleView'
import { describeEntry, describeRenewal, describeQuiet } from './wording'

const item = (change: Partial<ScheduleItemView>) =>
  ({ status: 'ok', minderSince: null, lastDoneDate: null, lastDoneOdometer: null, ...change }) as ScheduleItemView
const miles = (remaining: number): Countdown => ({ kind: 'miles', remaining, used: 0, from: 0, to: 0 })
const since = { code: 'B1', date: '2026-01-05' }

describe('describeEntry', () => {
  it.each([
    [{ kind: 'item', item: item({}), countdown: miles(9500) }, 'OK, 9,500 mi left'],
    [{ kind: 'item', item: item({ status: 'soon' }), countdown: miles(800) }, 'Due soon, 800 mi left'],
    [{ kind: 'item', item: item({ status: 'overdue' }), countdown: miles(-1300) }, '1,300 mi overdue'],
    [{ kind: 'item', item: item({ status: 'overdue', minderSince: since }), countdown: miles(9500) }, 'Overdue, Minder B1'],
    [{ kind: 'minder', item: { serviceName: 'x', status: 'overdue', since } }, 'Overdue, Minder B1'],
    [{ kind: 'item', item: item({ status: 'unknown' }), countdown: null }, 'Not set'],
    [{ kind: 'item', item: item({ status: 'unknown', lastDoneOdometer: 100 }), countdown: null }, 'Needs mileage'],
  ] as const)('describes %j', (entry, text) => {
    expect(describeEntry(entry)).toBe(text)
  })
})

describe('describeRenewal', () => {
  const current = { id: 1, expiresOn: '2027-01-31', costCents: null, hasFile: false }

  it('uses the full date for registration and the month for inspection', () => {
    expect(describeRenewal({ kind: 'registration', status: 'ok', current, history: [] })).toBe(
      'OK, expires Jan 31, 2027',
    )
    expect(describeRenewal({ kind: 'inspection', status: 'overdue', current, history: [] })).toBe(
      'Overdue, expired Jan 2027',
    )
  })

  it('says when no date is set', () => {
    expect(describeRenewal({ kind: 'inspection', status: 'unknown', current: null, history: [] })).toBe('Not set')
  })
})

describe('describeQuiet', () => {
  const detail = (...statuses: string[]) =>
    ({ items: statuses.map((status) => ({ status })), dueItems: [], renewals: [] }) as unknown as VehicleDetailResponse

  it('tells nothing due apart from nothing tracked', () => {
    expect(describeQuiet(detail('unknown', 'ok'))).toBe('Nothing due')
    expect(describeQuiet(detail('unknown', 'unknown'))).toBe('Nothing tracked yet')
  })
})
