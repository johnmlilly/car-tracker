import { describe, expect, it } from 'vitest'
import { estimateMileage, estimateMileageOn, fillMissingMileage } from './mileage'

const r = (date: string, odometer: number) => ({ date, odometer })

describe('estimateMileage', () => {
  it('returns null without readings', () => {
    expect(estimateMileage([], '2026-11-07')).toBeNull()
  })

  it('uses a single reading as-is with no rate', () => {
    expect(estimateMileage([r('2026-10-01', 61_000)], '2026-11-07')).toEqual({
      estimate: 61_000,
      latest: { date: '2026-10-01', odometer: 61_000 },
      milesPerDay: null,
    })
  })

  it('extrapolates from the oldest reading within 12 months', () => {
    const readings = [
      r('2025-06-01', 40_000), // outside the window, ignored
      r('2026-01-01', 50_000),
      r('2026-06-01', 55_000),
      r('2026-11-01', 60_000),
    ]
    const result = estimateMileage(readings, '2026-11-11')
    expect(result?.milesPerDay).toBeCloseTo(10_000 / 304)
    expect(result?.estimate).toBe(60_000 + Math.round((10_000 / 304) * 10))
  })

  it('falls back to the newest older reading when none is within 12 months', () => {
    const readings = [r('2024-01-01', 10_000), r('2024-11-01', 20_000), r('2026-11-01', 40_000)]
    expect(estimateMileage(readings, '2026-11-01')?.milesPerDay).toBeCloseTo(20_000 / 730)
  })

  it('has no rate when every other reading is under 14 days older', () => {
    const result = estimateMileage([r('2026-10-25', 59_800), r('2026-11-01', 60_000)], '2026-12-01')
    expect(result).toEqual({
      estimate: 60_000,
      latest: { date: '2026-11-01', odometer: 60_000 },
      milesPerDay: null,
    })
  })

  it('uses a reading exactly 14 days older as the anchor', () => {
    const result = estimateMileage([r('2026-10-18', 59_300), r('2026-11-01', 60_000)], '2026-11-01')
    expect(result?.milesPerDay).toBe(50)
  })

  it('ignores input order and picks the higher reading on the same date as latest', () => {
    const readings = [r('2026-11-01', 60_100), r('2026-10-01', 59_000), r('2026-11-01', 60_000)]
    const result = estimateMileage(readings, '2026-11-01')
    expect(result?.latest).toEqual({ date: '2026-11-01', odometer: 60_100 })
    expect(result?.milesPerDay).toBeCloseTo(1_100 / 31)
  })

  it('rounds the extrapolated miles', () => {
    const readings = [r('2026-10-01', 0), r('2026-11-01', 100)] // 100/31 per day
    expect(estimateMileage(readings, '2026-11-02')?.estimate).toBe(103)
  })

  it('floors a negative rate at zero', () => {
    const readings = [r('2026-10-01', 61_000), r('2026-11-01', 60_000)]
    const result = estimateMileage(readings, '2026-12-01')
    expect(result?.milesPerDay).toBe(0)
    expect(result?.estimate).toBe(60_000)
  })

  it('does not extrapolate when today is the latest reading date', () => {
    const readings = [r('2026-10-01', 59_000), r('2026-11-01', 60_000)]
    expect(estimateMileage(readings, '2026-11-01')?.estimate).toBe(60_000)
  })
})

describe('estimateMileageOn', () => {
  const readings = [r('2026-03-01', 53_000), r('2026-01-01', 50_000), r('2026-01-31', 51_500)]

  it('is null without a reading on or before the date', () => {
    expect(estimateMileageOn([], '2026-02-01')).toBeNull()
    expect(estimateMileageOn(readings, '2025-12-31')).toBeNull()
  })

  it('uses the highest reading on the date', () => {
    expect(estimateMileageOn([...readings, r('2026-01-31', 51_520)], '2026-01-31')).toBe(51_520)
  })

  it('follows a straight line between the nearest readings, rounded', () => {
    expect(estimateMileageOn(readings, '2026-01-16')).toBe(50_750)
    expect(estimateMileageOn(readings, '2026-02-10')).toBe(51_500 + Math.round((1_500 * 10) / 29))
  })

  it('projects past the last reading like the current mileage estimate', () => {
    expect(estimateMileageOn(readings, '2026-04-01')).toBe(estimateMileage(readings, '2026-04-01')!.estimate)
    expect(estimateMileageOn(readings, '2026-04-01')).toBeGreaterThan(53_000)
  })

  it('uses the latest reading when there is no rate', () => {
    expect(estimateMileageOn([r('2026-01-01', 50_000)], '2026-04-01')).toBe(50_000)
  })
})

describe('fillMissingMileage', () => {
  it('marks estimates and leaves known and unknowable mileage alone', () => {
    const records = [
      { id: 1, date: '2026-01-16', odometer: 50_700 },
      { id: 2, date: '2026-01-16', odometer: null },
      { id: 3, date: '2025-01-01', odometer: null },
    ]
    expect(fillMissingMileage(records, [r('2026-01-01', 50_000), r('2026-01-31', 51_500)])).toEqual([
      records[0],
      { id: 2, date: '2026-01-16', odometer: 50_750, estimated: true },
      records[2],
    ])
  })
})
