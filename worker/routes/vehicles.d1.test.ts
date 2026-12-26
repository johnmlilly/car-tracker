import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { VehicleDetailResponse, VehiclesResponse } from '../../shared/api'
import { todayInEastern } from '../../shared/schedule'
import app from '../index'
import { startPlatform } from '../test/platform'

let env: Env
let dispose: () => Promise<void>

beforeEach(async () => {
  ;({ env, dispose } = await startPlatform())
})

afterEach(async () => {
  await dispose()
})

async function vehicles(): Promise<VehiclesResponse['vehicles']> {
  const res = await app.request('/api/vehicles', {}, env)
  expect(res.status).toBe(200)
  return ((await res.json()) as VehiclesResponse).vehicles
}

describe('GET /api/vehicles nextDue', () => {
  it('is null when no item has a baseline', async () => {
    for (const v of await vehicles()) expect(v.nextDue).toBeNull()
  })

  it('names the most urgent item for a vehicle', async () => {
    const corolla = (await vehicles()).find((v) => v.name === '2019 Toyota Corolla')!
    const { results } = await env.DB.prepare(
      `SELECT si.id AS id, s.name AS name FROM schedule_items si
       JOIN services s ON s.id = si.service_id WHERE si.vehicle_id = ?`,
    )
      .bind(corolla.id)
      .all<{ id: number; name: string }>()
    const tire = results.find((r) => r.name === 'Tire rotation')!
    const brake = results.find((r) => r.name === 'Brake fluid')!
    await env.DB.prepare(
      `UPDATE schedule_items SET baseline_date = '2000-01-01' WHERE id = ?`,
    ).bind(tire.id).run()
    await env.DB.prepare(
      `UPDATE schedule_items SET baseline_date = date('now', '-1 day') WHERE id = ?`,
    ).bind(brake.id).run()

    const next = (await vehicles()).find((v) => v.id === corolla.id)!.nextDue
    expect(next).toMatchObject({ serviceName: 'Tire rotation', status: 'overdue', minder: null })
    expect(next?.countdown).toMatchObject({ kind: 'days' })
  })
})

describe('GET /api/vehicles/:id last done record', () => {
  it('follows the newest record and falls back when it is deleted', async () => {
    const corolla = (await vehicles()).find((v) => v.name === '2019 Toyota Corolla')!
    const tire = (await env.DB.prepare(`SELECT id FROM services WHERE name = 'Tire rotation'`).first<{ id: number }>())!
    const tireItem = async () => {
      const res = await app.request(`/api/vehicles/${corolla.id}`, {}, env)
      expect(res.status).toBe(200)
      return ((await res.json()) as VehicleDetailResponse).items.find((i) => i.serviceName === 'Tire rotation')!
    }
    const addRecord = async (date: string, odometer: number) => {
      const res = await app.request(
        `/api/vehicles/${corolla.id}/service-records`,
        {
          method: 'POST',
          body: JSON.stringify({ date, odometer, items: [{ description: 'Rotate tires', serviceId: tire.id }] }),
          headers: { 'Content-Type': 'application/json' },
        },
        env,
      )
      expect(res.status).toBe(201)
      return (await env.DB.prepare('SELECT max(id) AS id FROM service_records').first<{ id: number }>())!.id
    }

    await env.DB.prepare(
      `UPDATE schedule_items SET baseline_date = '2024-01-01', baseline_odometer = 40000
       WHERE vehicle_id = ? AND service_id = ?`,
    ).bind(corolla.id, tire.id).run()
    expect(await tireItem()).toMatchObject({ lastDoneDate: '2024-01-01', lastDoneRecordId: null })

    // Entered newest first, so the id can't just be the latest entry.
    const newer = await addRecord('2025-06-01', 52000)
    const older = await addRecord('2024-12-01', 46000)
    expect(await tireItem()).toMatchObject({
      lastDoneDate: '2025-06-01',
      lastDoneOdometer: 52000,
      lastDoneRecordId: newer,
    })

    const deleted = await app.request(`/api/service-records/${newer}`, { method: 'DELETE' }, env)
    expect(deleted.ok).toBe(true)
    expect(await tireItem()).toMatchObject({
      lastDoneDate: '2024-12-01',
      lastDoneOdometer: 46000,
      lastDoneRecordId: older,
    })
  })
})

describe('GET /api/vehicles/:id records without an odometer', () => {
  const daysAgo = (days: number) => todayInEastern(new Date(Date.now() - days * 86_400_000))

  async function setup() {
    const corolla = (await vehicles()).find((v) => v.name === '2019 Toyota Corolla')!
    const tire = (await env.DB.prepare(`SELECT id FROM services WHERE name = 'Tire rotation'`).first<{ id: number }>())!
    const post = async (path: string, body: unknown) => {
      const res = await app.request(
        `/api/vehicles/${corolla.id}/${path}`,
        { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } },
        env,
      )
      expect(res.status).toBe(201)
    }
    await env.DB.prepare(
      `UPDATE schedule_items SET baseline_date = ?, baseline_odometer = 40000 WHERE vehicle_id = ? AND service_id = ?`,
    ).bind(daysAgo(150), corolla.id, tire.id).run()
    return {
      logOdometer: (date: string, odometer: number) => post('odometer', { date, odometer }),
      addRecord: (date: string) =>
        post('service-records', { date, odometer: null, items: [{ description: 'Rotate tires', serviceId: tire.id }] }),
      tireItem: async () => {
        const res = await app.request(`/api/vehicles/${corolla.id}`, {}, env)
        return ((await res.json()) as VehicleDetailResponse).items.find((i) => i.serviceName === 'Tire rotation')!
      },
    }
  }

  it('counts miles from the estimate on the service date without storing it', async () => {
    const { logOdometer, addRecord, tireItem } = await setup()
    await logOdometer(daysAgo(100), 41000)
    await logOdometer(daysAgo(0), 46000)
    expect(await tireItem()).toMatchObject({ nextDueMiles: 45000, status: 'overdue' })

    await addRecord(daysAgo(50))
    expect(await tireItem()).toMatchObject({
      lastDoneOdometer: 43500,
      lastDoneOdometerEstimated: true,
      needsMileageRecordId: null,
      nextDueMiles: 48500,
      status: 'ok',
    })
    const { results } = await env.DB.prepare('SELECT odometer FROM odometer_logs ORDER BY odometer').all()
    expect(results).toEqual([{ odometer: 41000 }, { odometer: 46000 }])
    expect(await env.DB.prepare('SELECT odometer FROM service_records').first()).toEqual({ odometer: null })
  })

  it('drops outdated miles and names the record when no estimate is possible', async () => {
    const { logOdometer, addRecord, tireItem } = await setup()
    await logOdometer(daysAgo(0), 46000)
    await addRecord(daysAgo(50))
    const record = (await env.DB.prepare('SELECT id FROM service_records').first<{ id: number }>())!
    expect(await tireItem()).toMatchObject({
      lastDoneOdometer: null,
      lastDoneOdometerEstimated: false,
      needsMileageRecordId: record.id,
      nextDueMiles: null,
      status: 'ok',
    })
  })
})

describe('GET /api/vehicles/:id other maintenance', () => {
  it('returns the newest record for each service, per vehicle', async () => {
    const [odyssey, corolla] = await vehicles()
    const battery = (await env.DB.prepare(`SELECT id FROM services WHERE name = 'Battery'`).first<{ id: number }>())!
    const list = async (vehicleId: number) => {
      const res = await app.request(`/api/vehicles/${vehicleId}`, {}, env)
      expect(res.status).toBe(200)
      return ((await res.json()) as VehicleDetailResponse).otherMaintenance
    }
    const lastBattery = async (vehicleId: number) =>
      (await list(vehicleId)).find((s) => s.serviceName === 'Battery')!.lastDone
    const addRecord = async (date: string, odometer: number | null) => {
      const res = await app.request(
        `/api/vehicles/${corolla.id}/service-records`,
        {
          method: 'POST',
          body: JSON.stringify({ date, odometer, items: [{ description: 'New battery', serviceId: battery.id }] }),
          headers: { 'Content-Type': 'application/json' },
        },
        env,
      )
      expect(res.status).toBe(201)
      return (await env.DB.prepare('SELECT max(id) AS id FROM service_records').first<{ id: number }>())!.id
    }

    expect((await list(corolla.id)).map((s) => [s.serviceName, s.lastDone])).toEqual([
      ['Battery', null],
      ['Brake pads and rotors', null],
      ['New tires', null],
      ['Wheel alignment', null],
      ['Wiper blades', null],
    ])

    // Entered newest first, and the newest has no mileage to borrow from the older one.
    const newer = await addRecord('2025-06-01', null)
    const older = await addRecord('2021-06-01', 30000)
    expect(await lastBattery(corolla.id)).toEqual({ recordId: newer, date: '2025-06-01', odometer: null })
    expect(await lastBattery(odyssey.id)).toBeNull()

    const sameDay = await addRecord('2025-06-01', 52000)
    expect(await lastBattery(corolla.id)).toEqual({ recordId: sameDay, date: '2025-06-01', odometer: 52000 })

    for (const id of [newer, sameDay]) {
      expect((await app.request(`/api/service-records/${id}`, { method: 'DELETE' }, env)).ok).toBe(true)
    }
    expect(await lastBattery(corolla.id)).toEqual({ recordId: older, date: '2021-06-01', odometer: 30000 })

    const after = (await vehicles()).find((v) => v.id === corolla.id)!
    expect(after.attention).toEqual(corolla.attention)
    expect(after.nextDue).toEqual(corolla.nextDue)
  })
})
