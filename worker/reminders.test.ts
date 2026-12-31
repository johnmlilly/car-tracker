import { describe, expect, it } from 'vitest'
import type { ItemStatus, RenewalKind, ScheduleItemView } from '../shared/api'
import { renewalStatus } from '../shared/renewals'
import { attentionItems, isSendTime, planReminder, type SentStatuses, type VehicleStatus } from './reminders'

const MONDAY = '2026-12-28'
const TUESDAY = '2026-12-29'

function tires(status: ItemStatus, nextDueMiles: number): ScheduleItemView {
  return {
    id: 1,
    serviceName: 'Tire rotation',
    intervalMiles: 5000,
    intervalMonths: null,
    baselineDate: null,
    baselineOdometer: null,
    lastDoneDate: null,
    lastDoneOdometer: nextDueMiles - 5000,
    lastDoneOdometerEstimated: false,
    lastDoneRecordId: null,
    needsMileageRecordId: null,
    nextDueDate: null,
    nextDueMiles,
    status,
    minderSince: null,
  }
}

const renewal = (kind: RenewalKind, expiresOn: string, today: string) => ({
  kind,
  status: renewalStatus(kind, expiresOn, today),
  current: { id: 1, expiresOn, costCents: null, hasFile: false },
  history: [],
})

function car(over: Partial<VehicleStatus> = {}): VehicleStatus {
  return {
    vehicle: {
      id: 2,
      name: '2019 Toyota Corolla',
      scheduleModel: 'interval',
      attention: null,
      mileage: { estimate: 80_000, latest: { date: '2026-12-20', odometer: 80_000 }, milesPerDay: null },
      nextDue: null,
      nextExpiration: null,
    },
    items: [],
    dueItems: [],
    renewals: [],
    ...over,
  }
}

describe('isSendTime', () => {
  it.each([
    ['2026-12-28T13:00:00Z', true],
    ['2026-12-28T12:00:00Z', false],
    ['2026-07-06T12:00:00Z', true],
    ['2026-07-06T13:00:00Z', false],
    // The days the clocks change.
    ['2027-03-14T12:00:00Z', true],
    ['2027-03-14T13:00:00Z', false],
    ['2026-11-01T12:00:00Z', false],
    ['2026-11-01T13:00:00Z', true],
  ])('%s is %s', (time, expected) => {
    expect(isSendTime(new Date(time))).toBe(expected)
  })
})

const TIRES = '2:service:Tire rotation'
const plan = (status: VehicleStatus, today: string, sent: SentStatuses = new Map()) =>
  planReminder(attentionItems(status, today), sent, today)

describe('planReminder on Monday', () => {
  it('lists everything overdue and due soon', () => {
    const status = car({
      items: [tires('overdue', 79_660)],
      dueItems: [
        { serviceName: 'Multi-point inspection', status: 'overdue', since: { code: 'B', date: '2026-12-01' } },
      ],
      renewals: [renewal('registration', '2026-12-19', MONDAY), renewal('inspection', '2026-12-31', MONDAY)],
    })
    const reminder = plan(status, MONDAY)
    expect(reminder?.email).toEqual({
      subject: 'Car maintenance: 3 overdue, 1 due soon',
      text: `Overdue
- 2019 Toyota Corolla: Multi-point inspection, Minder B
- 2019 Toyota Corolla: Tire rotation, 340 mi overdue
- 2019 Toyota Corolla: Registration, 9 days overdue (expired Dec 19, 2026)

Due soon
- 2019 Toyota Corolla: Inspection, 3 days left (expires Dec 2026)
`,
    })
    expect(reminder?.items).toHaveLength(4)
  })

  it('stays quiet when everything due soon was already sent', () => {
    const status = car({ items: [tires('soon', 80_500)] })
    expect(plan(status, MONDAY)?.email.subject).toBe('Car maintenance: 1 due soon')
    expect(plan(status, MONDAY, new Map([[TIRES, 'soon']]))).toBeNull()
  })

  it('lists items already sent when something else is newly due soon', () => {
    const status = car({
      items: [tires('soon', 80_500)],
      renewals: [renewal('inspection', '2026-12-31', MONDAY)],
    })
    expect(plan(status, MONDAY, new Map([[TIRES, 'soon']]))?.email.subject).toBe('Car maintenance: 2 due soon')
  })

  it('repeats overdue items that were already sent', () => {
    const status = car({ items: [tires('overdue', 79_000)] })
    expect(plan(status, MONDAY, new Map([[TIRES, 'overdue']]))?.email.subject).toBe('Car maintenance: 1 overdue')
  })

  it('sends nothing when nothing needs attention', () => {
    expect(plan(car({ items: [tires('ok', 84_000)] }), MONDAY)).toBeNull()
  })
})

describe('planReminder on other days', () => {
  it('lists only newly overdue items', () => {
    const status = car({
      items: [tires('overdue', 79_000)],
      renewals: [renewal('registration', '2026-12-28', TUESDAY), renewal('inspection', '2026-12-31', TUESDAY)],
    })
    const reminder = plan(status, TUESDAY, new Map([[TIRES, 'overdue']]))
    expect(reminder?.email).toEqual({
      subject: 'Car maintenance: 1 newly overdue',
      text: `Newly overdue
- 2019 Toyota Corolla: Registration, 1 day overdue (expired Dec 28, 2026)
`,
    })
    expect(reminder?.items.map((item) => item.key)).toEqual(['2:renewal:registration'])
  })

  it('counts an item sent as due soon as newly overdue', () => {
    const status = car({ items: [tires('overdue', 79_000)] })
    expect(plan(status, TUESDAY, new Map([[TIRES, 'soon']]))).not.toBeNull()
  })

  it('sends nothing for items that are only due soon', () => {
    expect(plan(car({ items: [tires('soon', 80_500)] }), TUESDAY)).toBeNull()
  })
})
