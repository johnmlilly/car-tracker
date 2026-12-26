import { describe, expect, it } from 'vitest'
import {
  addMonths,
  computeDue,
  computeStatus,
  isIsoDate,
  resolveLastDone,
  todayInEastern,
} from './schedule'

describe('todayInEastern', () => {
  it('uses the Eastern date, not UTC', () => {
    expect(todayInEastern(new Date('2026-11-08T03:00:00Z'))).toBe('2026-11-07')
    expect(todayInEastern(new Date('2026-11-08T06:00:00Z'))).toBe('2026-11-08')
  })
})

describe('isIsoDate', () => {
  it('accepts real dates and rejects malformed or impossible ones', () => {
    expect(isIsoDate('2024-02-29')).toBe(true)
    expect(isIsoDate('2026-02-29')).toBe(false)
    expect(isIsoDate('2026-13-01')).toBe(false)
    expect(isIsoDate('2026-1-01')).toBe(false)
    expect(isIsoDate('')).toBe(false)
  })
})

describe('addMonths', () => {
  it('adds calendar months across years', () => {
    expect(addMonths('2026-03-15', 12)).toBe('2027-03-15')
    expect(addMonths('2026-11-07', 6)).toBe('2027-05-07')
  })
  it('clamps to the end of shorter months', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2027-01-31', 13)).toBe('2028-02-29')
    expect(addMonths('2026-08-31', 1)).toBe('2026-09-30')
  })
})

describe('computeDue', () => {
  const base = {
    intervalMiles: 10000,
    intervalMonths: 12,
    lastDoneDate: null,
    lastDoneOdometer: null,
  }

  it('returns nulls without a last-done point', () => {
    expect(computeDue(base)).toEqual({ nextDueDate: null, nextDueMiles: null })
  })
  it('computes both dimensions when both are known', () => {
    expect(computeDue({ ...base, lastDoneDate: '2026-08-01', lastDoneOdometer: 61000 })).toEqual({
      nextDueDate: '2027-08-01',
      nextDueMiles: 71000,
    })
  })
  it('leaves a dimension null when the interval lacks it', () => {
    expect(
      computeDue({
        ...base,
        intervalMonths: null,
        lastDoneDate: '2026-08-01',
        lastDoneOdometer: 5,
      }),
    ).toEqual({ nextDueDate: null, nextDueMiles: 10005 })
  })
})

describe('resolveLastDone', () => {
  const noBaseline = { baselineDate: null, baselineOdometer: null }
  const baseline = { baselineDate: '2026-03-01', baselineOdometer: 50000 }
  const actual = { lastDoneOdometerEstimated: false, needsMileageRecordId: null }

  it('is empty with no baseline and no records', () => {
    expect(resolveLastDone(noBaseline, [])).toEqual({ ...actual, lastDoneDate: null, lastDoneOdometer: null, lastDoneRecordId: null })
  })
  it('uses the baseline alone', () => {
    expect(resolveLastDone(baseline, [])).toEqual({
      ...actual,
      lastDoneDate: '2026-03-01',
      lastDoneOdometer: 50000,
      lastDoneRecordId: null,
    })
  })
  it('uses records alone, newest date and highest odometer in any order', () => {
    const records = [
      { id: 1, date: '2026-09-01', odometer: 58000 },
      { id: 2, date: '2026-01-15', odometer: 49000 },
    ]
    expect(resolveLastDone(noBaseline, records)).toEqual({
      ...actual,
      lastDoneDate: '2026-09-01',
      lastDoneOdometer: 58000,
      lastDoneRecordId: 1,
    })
  })
  it('prefers a newer record over the baseline', () => {
    expect(resolveLastDone(baseline, [{ id: 7, date: '2026-06-01', odometer: 54000 }])).toEqual({
      ...actual,
      lastDoneDate: '2026-06-01',
      lastDoneOdometer: 54000,
      lastDoneRecordId: 7,
    })
  })
  it('keeps a newer baseline over an older record', () => {
    expect(resolveLastDone(baseline, [{ id: 7, date: '2025-12-01', odometer: 47000 }])).toEqual({
      ...actual,
      lastDoneDate: '2026-03-01',
      lastDoneOdometer: 50000,
      lastDoneRecordId: null,
    })
  })
  it('uses an estimated mileage and marks it', () => {
    const records = [{ id: 7, date: '2026-06-01', odometer: 53500, estimated: true }]
    expect(resolveLastDone(baseline, records)).toEqual({
      lastDoneDate: '2026-06-01',
      lastDoneOdometer: 53500,
      lastDoneOdometerEstimated: true,
      lastDoneRecordId: 7,
      needsMileageRecordId: null,
    })
  })
  it('prefers an actual mileage over an equal estimate, in any order', () => {
    const records = [
      { id: 7, date: '2026-06-01', odometer: 53500 },
      { id: 8, date: '2026-06-10', odometer: 53500, estimated: true },
    ]
    for (const list of [records, records.toReversed()]) {
      expect(resolveLastDone(baseline, list)).toMatchObject({
        lastDoneOdometer: 53500,
        lastDoneOdometerEstimated: false,
      })
    }
    expect(resolveLastDone({ ...baseline, baselineOdometer: 53500 }, [records[1]])).toMatchObject({
      lastDoneOdometerEstimated: false,
    })
  })
  it('drops older miles and flags the newest record without mileage', () => {
    const records = [
      { id: 6, date: '2026-05-01', odometer: null },
      { id: 7, date: '2026-06-01', odometer: null },
      { id: 8, date: '2026-06-01', odometer: null },
    ]
    for (const list of [records, records.toReversed()]) {
      expect(resolveLastDone(baseline, list)).toEqual({
        lastDoneDate: '2026-06-01',
        lastDoneOdometer: null,
        lastDoneOdometerEstimated: false,
        lastDoneRecordId: 8,
        needsMileageRecordId: 8,
      })
    }
    expect(resolveLastDone({ baselineDate: null, baselineOdometer: 50000 }, records)).toMatchObject({
      lastDoneOdometer: null,
      needsMileageRecordId: 8,
    })
  })
  it('keeps known miles dated on or after a record without mileage', () => {
    const missing = { id: 7, date: '2026-03-01', odometer: null }
    expect(resolveLastDone(baseline, [missing])).toMatchObject({ lastDoneOdometer: 50000, needsMileageRecordId: null })
    expect(
      resolveLastDone(noBaseline, [missing, { id: 8, date: '2026-04-01', odometer: 51000 }]),
    ).toMatchObject({ lastDoneOdometer: 51000, needsMileageRecordId: null })
  })
  it('does not ask for the mileage of a record older than a date-only baseline', () => {
    expect(
      resolveLastDone({ baselineDate: '2026-08-01', baselineOdometer: null }, [
        { id: 7, date: '2026-05-01', odometer: null },
      ]),
    ).toMatchObject({ lastDoneOdometer: null, needsMileageRecordId: null })
  })
  it('combines a date-only baseline with a record odometer', () => {
    expect(
      resolveLastDone({ baselineDate: '2026-08-01', baselineOdometer: null }, [
        { id: 7, date: '2026-05-01', odometer: 52000 },
      ]),
    ).toEqual({ ...actual, lastDoneDate: '2026-08-01', lastDoneOdometer: 52000, lastDoneRecordId: null })
  })
  it('names the record when its date ties the baseline', () => {
    expect(resolveLastDone(baseline, [{ id: 7, date: '2026-03-01', odometer: 50000 }]).lastDoneRecordId).toBe(7)
  })
  it('names the highest id when records share the newest date, in any order', () => {
    const records = [
      { id: 3, date: '2026-06-01', odometer: 54000 },
      { id: 9, date: '2026-06-01', odometer: null },
      { id: 5, date: '2026-06-01', odometer: 54000 },
      { id: 12, date: '2026-04-01', odometer: 52000 },
    ]
    expect(resolveLastDone(baseline, records).lastDoneRecordId).toBe(9)
    expect(resolveLastDone(baseline, records.toReversed()).lastDoneRecordId).toBe(9)
  })
})

describe('computeStatus', () => {
  const today = '2026-11-07'

  it('is unknown when nothing is computable', () => {
    expect(computeStatus({ nextDueDate: null, nextDueMiles: null }, today, null)).toBe('unknown')
    expect(computeStatus({ nextDueDate: null, nextDueMiles: 70000 }, today, null)).toBe('unknown')
  })
  it('uses the 30-day soon window inclusively', () => {
    expect(computeStatus({ nextDueDate: '2026-12-08', nextDueMiles: null }, today, null)).toBe('ok')
    expect(computeStatus({ nextDueDate: '2026-12-07', nextDueMiles: null }, today, null)).toBe(
      'soon',
    )
    expect(computeStatus({ nextDueDate: today, nextDueMiles: null }, today, null)).toBe('soon')
    expect(computeStatus({ nextDueDate: '2026-11-06', nextDueMiles: null }, today, null)).toBe(
      'overdue',
    )
  })
  it('uses the 1,000-mile soon window inclusively when mileage is known', () => {
    const due = { nextDueDate: null, nextDueMiles: 70000 }
    expect(computeStatus(due, today, 68999)).toBe('ok')
    expect(computeStatus(due, today, 69000)).toBe('soon')
    expect(computeStatus(due, today, 70000)).toBe('soon')
    expect(computeStatus(due, today, 70001)).toBe('overdue')
  })
  it('takes the worse of date and mileage', () => {
    expect(computeStatus({ nextDueDate: '2027-06-01', nextDueMiles: 70000 }, today, 70500)).toBe(
      'overdue',
    )
    expect(computeStatus({ nextDueDate: '2026-11-20', nextDueMiles: 90000 }, today, 60000)).toBe(
      'soon',
    )
  })
})
