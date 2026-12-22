import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { VehicleDetailResponse, VehiclesResponse } from '../../shared/api'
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
