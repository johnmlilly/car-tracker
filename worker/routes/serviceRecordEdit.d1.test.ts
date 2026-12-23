import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ServiceRecordsResponse, VehicleDetailResponse } from '../../shared/api'
import { addMonths, todayInEastern } from '../../shared/schedule'
import app from '../index'
import { startPlatform } from '../test/platform'

let env: Env
let dispose: () => Promise<void>
let odyssey: number
let corolla: number
let oil: number
let tires: number

const today = todayInEastern(new Date())
const lastMonth = addMonths(today, -1)
const twoMonthsAgo = addMonths(today, -2)

beforeEach(async () => {
  ;({ env, dispose } = await startPlatform())
  odyssey = await idOf('SELECT id FROM vehicles WHERE name = ?', '2024 Honda Odyssey')
  corolla = await idOf('SELECT id FROM vehicles WHERE name = ?', '2019 Toyota Corolla')
  oil = await idOf('SELECT id FROM services WHERE name = ?', 'Oil and filter change')
  tires = await idOf('SELECT id FROM services WHERE name = ?', 'Tire rotation')
})

afterEach(async () => {
  await dispose()
})

async function idOf(sql: string, ...params: unknown[]): Promise<number> {
  const row = await env.DB.prepare(sql).bind(...params).first<{ id: number }>()
  if (!row) throw new Error(`No row for ${sql}`)
  return row.id
}

function send(method: 'POST' | 'PUT', path: string, body: unknown) {
  return app.request(
    path,
    { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } },
    env,
  )
}

interface Body {
  date?: string
  odometer?: number | null
  shop?: string | null
  totalCents?: number | null
  items: { description: string; serviceId: number | null; amountCents?: number | null }[]
}

const oilLine = () => ({ description: 'Oil', serviceId: oil })
const tireLine = () => ({ description: 'Tires', serviceId: tires })

async function createRecord(vehicle: number, body: Body): Promise<number> {
  const res = await send('POST', `/api/vehicles/${vehicle}/service-records`, { date: today, ...body })
  expect(res.status).toBe(201)
  return idOf('SELECT max(id) AS id FROM service_records')
}

const edit = (id: number, body: Body) =>
  send('PUT', `/api/service-records/${id}`, { date: today, ...body })

async function errorFields(res: Response) {
  expect(res.status).toBe(400)
  return ((await res.json()) as { error: { fields: Record<string, string> } }).error.fields
}

async function logCode(code: string, daysAgoIso?: string) {
  expect((await send('POST', `/api/vehicles/${odyssey}/minder`, { code })).status).toBe(201)
  if (daysAgoIso) {
    await env.DB.prepare('UPDATE minder_logs SET logged_at = ? WHERE id = (SELECT max(id) FROM minder_logs)')
      .bind(`${daysAgoIso}T17:00:00.000Z`)
      .run()
  }
}

/** Service name -> id of the record that closed its Minder item, or null when open. */
async function closedBy(): Promise<Record<string, number | null>> {
  const { results } = await env.DB.prepare(
    `SELECT s.name AS name, i.service_record_id AS recordId
     FROM due_items d
     JOIN services s ON s.id = d.service_id
     LEFT JOIN service_items i ON i.id = d.closed_by_service_item_id`,
  ).all<{ name: string; recordId: number | null }>()
  return Object.fromEntries(results.map((r) => [r.name, r.recordId]))
}

async function snapshot() {
  const tables = ['service_records', 'service_items', 'odometer_logs', 'due_items', 'receipts']
  return Promise.all(
    tables.map(async (t) => (await env.DB.prepare(`SELECT * FROM ${t} ORDER BY id`).all()).results),
  )
}

async function schedule(vehicle: number): Promise<VehicleDetailResponse> {
  const res = await app.request(`/api/vehicles/${vehicle}`, {}, env)
  return (await res.json()) as VehicleDetailResponse
}

async function readings() {
  const { results } = await env.DB.prepare(
    'SELECT date, odometer, source, service_record_id AS recordId FROM odometer_logs ORDER BY id',
  ).all()
  return results
}

describe('PUT /api/service-records/:id against D1', () => {
  it('replaces the fields and lines, and leaves other records alone', async () => {
    const other = await createRecord(corolla, { shop: 'Other', items: [oilLine()] })
    const id = await createRecord(corolla, {
      shop: 'Old shop',
      totalCents: 100,
      items: [oilLine(), { description: 'Shop fee', serviceId: null }],
    })

    const res = await edit(id, {
      date: lastMonth,
      shop: ' New shop ',
      totalCents: 8999,
      items: [
        { description: 'Rotate', serviceId: tires, amountCents: 2500 },
        { description: 'Tax', serviceId: null, amountCents: null },
      ],
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as ServiceRecordsResponse
    expect(body.vehicle.id).toBe(corolla)
    expect(body.records.map((r) => r.id)).toEqual([other, id])
    expect(body.records[0]).toMatchObject({ shop: 'Other', items: [{ description: 'Oil', serviceId: oil }] })
    expect(body.records[1]).toMatchObject({
      date: lastMonth,
      odometer: null,
      shop: 'New shop',
      totalCents: 8999,
      source: 'manual',
      items: [
        { description: 'Rotate', serviceId: tires, serviceName: 'Tire rotation', amountCents: 2500 },
        { description: 'Tax', serviceId: null, amountCents: null },
      ],
    })
    expect(body.records[1].items).toHaveLength(2)
  })

  it('moves last done with the edited date and service', async () => {
    const id = await createRecord(corolla, { odometer: 42000, items: [oilLine()] })
    await edit(id, { date: lastMonth, odometer: 41000, items: [tireLine()] })

    const { items } = await schedule(corolla)
    expect(items.find((i) => i.serviceName === 'Oil and filter change')).toMatchObject({
      lastDoneDate: null,
      lastDoneOdometer: null,
      lastDoneRecordId: null,
    })
    expect(items.find((i) => i.serviceName === 'Tire rotation')).toMatchObject({
      lastDoneDate: lastMonth,
      lastDoneOdometer: 41000,
      lastDoneRecordId: id,
    })
  })

  it('updates, removes, and adds the record-owned odometer reading', async () => {
    const id = await createRecord(corolla, { odometer: 42000, items: [oilLine()] })

    // This edit and the next would conflict with the record's own old reading if it counted.
    expect((await edit(id, { date: lastMonth, odometer: 43000, items: [oilLine()] })).status).toBe(200)
    expect(await readings()).toEqual([{ date: lastMonth, odometer: 43000, source: 'record', recordId: id }])

    expect((await edit(id, { odometer: 41000, items: [oilLine()] })).status).toBe(200)
    expect(await readings()).toEqual([{ date: today, odometer: 41000, source: 'record', recordId: id }])

    expect((await edit(id, { odometer: null, items: [oilLine()] })).status).toBe(200)
    expect(await readings()).toEqual([])

    expect((await edit(id, { odometer: 41500, items: [oilLine()] })).status).toBe(200)
    expect(await readings()).toEqual([{ date: today, odometer: 41500, source: 'record', recordId: id }])
  })

  it("still checks the odometer against manual readings and other records' readings", async () => {
    await send('POST', `/api/vehicles/${corolla}/odometer`, { date: twoMonthsAgo, odometer: 40000 })
    await createRecord(corolla, { date: lastMonth, odometer: 41000, items: [oilLine()] })
    const id = await createRecord(corolla, { odometer: 42000, items: [oilLine()] })
    const before = await snapshot()

    expect(Object.keys(await errorFields(await edit(id, { odometer: 40500, items: [oilLine()] })))).toEqual([
      'odometer',
    ])
    await env.DB.prepare('DELETE FROM odometer_logs WHERE odometer = 41000').run()
    expect(Object.keys(await errorFields(await edit(id, { odometer: 39000, items: [oilLine()] })))).toEqual([
      'odometer',
    ])
    expect((await snapshot())[0]).toEqual(before[0])
  })

  it('changes nothing when a field is invalid', async () => {
    await logCode('A1')
    const id = await createRecord(odyssey, { odometer: 30000, items: [oilLine()] })
    const before = await snapshot()

    expect(await errorFields(await edit(id, { items: [] }))).toEqual({ items: 'Add at least one line item.' })
    expect(
      Object.keys(await errorFields(await edit(id, { items: [oilLine(), { description: 'x', serviceId: 9999 }] }))),
    ).toEqual(['items.1.serviceId'])
    expect(Object.keys(await errorFields(await edit(id, { date: '2999-01-01', items: [oilLine()] })))).toEqual([
      'date',
    ])
    expect(await snapshot()).toEqual(before)
  })

  it('returns 404 for an unknown or invalid id', async () => {
    expect((await edit(9999, { items: [oilLine()] })).status).toBe(404)
    expect((await send('PUT', '/api/service-records/abc', { date: today, items: [oilLine()] })).status).toBe(404)
  })

  it('saves the maximum number of lines', async () => {
    const id = await createRecord(corolla, { items: [oilLine()] })
    const items = Array.from({ length: 30 }, (_, n) => ({
      description: `Line ${n}`,
      serviceId: oil,
      amountCents: n,
    }))
    const res = await edit(id, { items })
    expect(res.status).toBe(200)
    const [record] = ((await res.json()) as ServiceRecordsResponse).records
    expect(record.items.map((i) => i.description)).toEqual(items.map((i) => i.description))
  })

  it('keeps, closes, and reopens Minder items as the lines change', async () => {
    await logCode('A1')
    const id = await createRecord(odyssey, { items: [oilLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': id, 'Tire rotation': null })

    await edit(id, { items: [tireLine(), oilLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': id, 'Tire rotation': id })

    await edit(id, { items: [tireLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': null, 'Tire rotation': id })
  })

  it('reopens a Minder item when the date moves before the code', async () => {
    await logCode('A', lastMonth)
    const id = await createRecord(odyssey, { items: [oilLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': id })

    await edit(id, { date: twoMonthsAgo, items: [oilLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': null })

    await edit(id, { items: [oilLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': id })
  })

  it('hands a Minder item to another record that covers it, and never takes one back', async () => {
    await logCode('A')
    const first = await createRecord(odyssey, { items: [oilLine()] })
    const second = await createRecord(odyssey, { items: [oilLine()] })

    await edit(first, { items: [tireLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': second })

    await edit(first, { items: [oilLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': second })
  })

  it('keeps a Minder item it still covers when another record covers it too', async () => {
    await logCode('A')
    const first = await createRecord(odyssey, { items: [oilLine()] })
    await createRecord(odyssey, { items: [oilLine()] })
    await edit(first, { shop: 'New', items: [oilLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': first })
  })

  it("never lets another vehicle's record close a Minder item", async () => {
    await logCode('A')
    const id = await createRecord(odyssey, { items: [oilLine()] })
    const other = await createRecord(corolla, { items: [tireLine()] })

    await edit(id, { items: [tireLine()] })
    await edit(other, { items: [oilLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': null })

    // A covering Corolla record must not take over an item the Odyssey record gives up.
    await edit(id, { items: [oilLine()] })
    await edit(id, { items: [tireLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': null })
  })

  it('changes nothing when a write fails partway', async () => {
    await logCode('A1')
    const id = await createRecord(odyssey, { odometer: 30000, items: [oilLine()] })
    const before = await snapshot()
    await env.DB.prepare(
      "CREATE TRIGGER fail_reading BEFORE INSERT ON odometer_logs BEGIN SELECT RAISE(ABORT, 'forced'); END",
    ).run()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await edit(id, { odometer: 31000, shop: 'New', items: [tireLine()] })
    logged.mockRestore()
    expect(res.status).toBe(500)
    expect(await snapshot()).toEqual(before)
  })

  it('does not close a code logged after the service the same day', async () => {
    const id = await createRecord(odyssey, { shop: 'Typo', items: [oilLine()] })
    await logCode('A')
    await edit(id, { shop: 'Fixed', items: [oilLine()] })
    expect(await closedBy()).toEqual({ 'Oil and filter change': null })
  })

  it('keeps the receipt link, status, source, and Minder code', async () => {
    const id = await createRecord(odyssey, { items: [oilLine()] })
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO receipts (id, vehicle_id, r2_key, content_type, status, uploaded_at)
         VALUES (7, ?, 'receipts/7', 'image/jpeg', 'confirmed', '2026-01-01T00:00:00.000Z')`,
      ).bind(odyssey),
      env.DB.prepare(
        "UPDATE service_records SET source = 'receipt', receipt_id = 7, minder_code = 'A1' WHERE id = ?",
      ).bind(id),
    ])

    const res = await edit(id, { shop: 'New', items: [tireLine()] })
    expect(((await res.json()) as ServiceRecordsResponse).records[0]).toMatchObject({
      shop: 'New',
      source: 'receipt',
      receipt: { id: 7, contentType: 'image/jpeg' },
    })
    expect(
      await env.DB.prepare('SELECT minder_code AS code FROM service_records WHERE id = ?').bind(id).first(),
    ).toEqual({ code: 'A1' })
    expect(await env.DB.prepare('SELECT status FROM receipts WHERE id = 7').first()).toEqual({
      status: 'confirmed',
    })
  })
})
