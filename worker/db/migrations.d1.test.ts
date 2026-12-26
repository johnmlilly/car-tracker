import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startPlatform } from '../test/platform'

let env: Env
let dispose: () => Promise<void>

beforeEach(async () => {
  ;({ env, dispose } = await startPlatform())
})

afterEach(async () => {
  await dispose()
})

describe('migrations', () => {
  it('gives the Corolla, and only the Corolla, a transmission fluid schedule', async () => {
    const { results } = await env.DB.prepare(
      `SELECT v.name AS vehicle, si.interval_miles AS miles, si.interval_months AS months
       FROM schedule_items si
       JOIN vehicles v ON v.id = si.vehicle_id
       JOIN services s ON s.id = si.service_id
       WHERE s.name = 'Transmission fluid'`,
    ).all()
    expect(results).toEqual([{ vehicle: '2019 Toyota Corolla', miles: 60_000, months: 72 }])
  })

  it('adds five other-maintenance services with no schedule or Minder code', async () => {
    const { results } = await env.DB.prepare(
      `SELECT name FROM services WHERE kind = 'other' ORDER BY name`,
    ).all<{ name: string }>()
    expect(results.map((r) => r.name)).toEqual([
      'Battery',
      'Brake pads and rotors',
      'New tires',
      'Wheel alignment',
      'Wiper blades',
    ])
    const counts = await env.DB.prepare(
      `SELECT (SELECT count(*) FROM services WHERE kind = 'scheduled') AS scheduled,
              (SELECT count(*) FROM schedule_items si JOIN services s ON s.id = si.service_id WHERE s.kind = 'other') AS items,
              (SELECT count(*) FROM minder_codes m JOIN services s ON s.id = m.service_id WHERE s.kind = 'other') AS codes`,
    ).first()
    expect(counts).toEqual({ scheduled: 13, items: 0, codes: 0 })
  })

  it('moves past state inspections off Multi-point inspection, and nothing else', async () => {
    const lines: [string, string | null, string | null][] = [
      ['Fee: Virginia State Inspection', 'Multi-point inspection', 'State inspection'],
      ['Performed Virginia Safety Inspection', 'Multi-point inspection', 'State inspection'],
      ['Multi-point inspection', 'Multi-point inspection', 'Multi-point inspection'],
      ['State inspection and oil', 'Oil and filter change', 'Oil and filter change'],
      ['State inspection', null, null],
    ]
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO service_records (id, vehicle_id, date) VALUES (1, 1, '2025-01-01')`),
      ...lines.map(([description, before]) =>
        env.DB.prepare(
          `INSERT INTO service_items (service_record_id, description, service_id)
           VALUES (1, ?1, (SELECT id FROM services WHERE name = ?2))`,
        ).bind(description, before),
      ),
    ])
    const sql = readFileSync(join(import.meta.dirname, '../../migrations/0013_state_inspection.sql'), 'utf8')
    await env.DB.prepare(sql.split('--> statement-breakpoint')[1]).run()
    const { results } = await env.DB.prepare(
      `SELECT i.description, s.name FROM service_items i LEFT JOIN services s ON s.id = i.service_id ORDER BY i.id`,
    ).all<{ description: string; name: string | null }>()
    expect(results.map((r) => [r.description, r.name])).toEqual(lines.map(([d, , after]) => [d, after]))

    const uses = await env.DB.prepare(
      `SELECT (SELECT count(*) FROM schedule_items WHERE service_id = s.id) AS items,
              (SELECT count(*) FROM minder_codes WHERE service_id = s.id) AS codes
       FROM services s WHERE s.name = 'State inspection'`,
    ).first()
    expect(uses).toEqual({ items: 0, codes: 0 })
  })

  it('links only obvious past lines to other maintenance', async () => {
    const expected: [string, string | null][] = [
      ['BATTERY, Duralast Gold', 'Battery'],
      ['INTERSTATE BATTERIES GROUP 35 STANDARD', 'Battery'],
      ['Front brake pads & rotors', 'Brake pads and rotors'],
      ['4 new tires, mount and balance', 'New tires'],
      ['Four wheel alignment', 'Wheel alignment'],
      ['Wiper blades', 'Wiper blades'],
      ['Battery test', null],
      ['Battery core charge', null],
      ['Recommend brake pads', null],
      ['Brake pad inspection', null],
      ['Wiper blades and battery', null],
      ['Rotate new tires', null],
      ['Cabin air filter', null],
      ['Shop supplies', null],
    ]
    const oil = `(SELECT id FROM services WHERE name = 'Oil and filter change')`
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO service_records (id, vehicle_id, date) VALUES (1, 1, '2025-01-01')`),
      ...expected.map(([description]) =>
        env.DB.prepare(`INSERT INTO service_items (service_record_id, description) VALUES (1, ?)`).bind(description),
      ),
      env.DB.prepare(
        `INSERT INTO service_items (service_record_id, description, service_id) VALUES (1, 'New battery', ${oil})`,
      ),
    ])
    const sql = readFileSync(join(import.meta.dirname, '../../migrations/0011_link_other_maintenance.sql'), 'utf8')
    const linked = async () => {
      await env.DB.prepare(sql).run()
      const { results } = await env.DB.prepare(
        `SELECT i.description, s.name FROM service_items i LEFT JOIN services s ON s.id = i.service_id ORDER BY i.id`,
      ).all<{ description: string; name: string | null }>()
      return results.map((r) => [r.description, r.name])
    }
    const final = [...expected, ['New battery', 'Oil and filter change']]
    expect(await linked()).toEqual(final)
    expect(await linked()).toEqual(final)
  })
})
