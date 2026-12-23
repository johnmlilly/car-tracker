import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RenewalEntry, VehicleDetailResponse, VehiclesResponse } from '../../shared/api'
import app from '../index'
import { FILE_MESSAGES } from '../receipt'
import { startPlatform } from '../test/platform'

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))
const PDF = bytes('%PDF-1.7\n')
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0])

let env: Env
let dispose: () => Promise<void>

beforeEach(async () => {
  ;({ env, dispose } = await startPlatform())
})

afterEach(async () => {
  vi.restoreAllMocks()
  await dispose()
})

type Body = { kind?: string; expires?: string; costCents?: string; file?: Uint8Array<ArrayBuffer> }

function renew(vehicleId: number | string, { file, ...rest }: Body, useEnv = env) {
  const form = new FormData()
  for (const [key, value] of Object.entries(rest)) form.set(key, value)
  if (file) form.set('file', new Blob([file]))
  return app.request(`/api/vehicles/${vehicleId}/renewals`, { method: 'POST', body: form }, useEnv)
}
async function saved(vehicleId: number, body: Body) {
  const res = await renew(vehicleId, body)
  expect(res.status).toBe(201)
  return (await res.json()) as RenewalEntry
}
const fieldsOf = async (res: Response) =>
  ((await res.json()) as { error: { fields?: Record<string, string> } }).error.fields
const detail = async (id: number) =>
  (await (await app.request(`/api/vehicles/${id}`, {}, env)).json()) as VehicleDetailResponse
const remove = (id: number | string, useEnv = env) =>
  app.request(`/api/renewals/${id}`, { method: 'DELETE' }, useEnv)
const objects = async () => (await env.RECEIPTS.list()).objects
const rowCount = async () =>
  (await env.DB.prepare('SELECT count(*) AS n FROM renewals').first<{ n: number }>())!.n

/** `env` with one bucket method replaced; the rest still reach the real bucket. */
function withBucket(overrides: Partial<Pick<R2Bucket, 'put' | 'delete'>>): Env {
  const bucket = {
    put: env.RECEIPTS.put.bind(env.RECEIPTS),
    delete: env.RECEIPTS.delete.bind(env.RECEIPTS),
    ...overrides,
  }
  return { ...env, RECEIPTS: bucket as unknown as R2Bucket }
}
/** Runs `sql` after the file is stored and before the row is inserted. */
const afterPut = (sql: string) =>
  withBucket({
    put: (async (key: string, value: ArrayBuffer) => {
      const stored = await env.RECEIPTS.put(key, value)
      await env.DB.prepare(sql).run()
      return stored
    }) as R2Bucket['put'],
  })

describe('reading renewals', () => {
  it('starts unset for both vehicles', async () => {
    for (const id of [1, 2]) {
      const { vehicle, renewals } = await detail(id)
      expect(renewals.map((r) => [r.kind, r.status, r.current])).toEqual([
        ['registration', 'unknown', null],
        ['inspection', 'unknown', null],
      ])
      expect(vehicle.nextExpiration).toBeNull()
      expect(vehicle.attention).toEqual({ soon: 0, overdue: 0 })
    }
  })

  it('returns current and past entries, counts them, and keeps vehicles apart', async () => {
    await saved(1, { kind: 'registration', expires: '2019-06-14', costCents: '4075' })
    await saved(1, { kind: 'registration', expires: '2020-06-14' })
    await saved(1, { kind: 'inspection', expires: '2099-02' })

    const { vehicle, renewals } = await detail(1)
    expect(renewals[0]).toMatchObject({
      status: 'overdue',
      current: { expiresOn: '2020-06-14', costCents: null, hasFile: false },
      history: [{ expiresOn: '2019-06-14', costCents: 4075, hasFile: false }],
    })
    expect(renewals[1]).toMatchObject({ status: 'ok', current: { expiresOn: '2099-02-28' }, history: [] })
    expect(vehicle.attention).toEqual({ soon: 0, overdue: 1 })
    expect(vehicle.nextDue).toBeNull()

    const list = (await (await app.request('/api/vehicles', {}, env)).json()) as VehiclesResponse
    expect(list.vehicles.map((v) => v.nextExpiration)).toEqual([
      { kind: 'registration', expiresOn: '2020-06-14', status: 'overdue' },
      null,
    ])
    expect((await detail(2)).renewals.every((r) => r.current === null)).toBe(true)
  })
})

describe('POST /api/vehicles/:id/renewals', () => {
  it('stores the entry and its file', async () => {
    const entry = await saved(1, {
      kind: 'inspection',
      expires: '2027-06',
      costCents: '2000',
      file: PDF,
    })
    expect(entry).toMatchObject({ expiresOn: '2027-06-30', costCents: 2000, hasFile: true })
    const [object] = await objects()
    expect(object.key).toMatch(/^renewals\/[0-9a-f-]{36}\.pdf$/)
  })

  it('requires a later date than the current one, per kind', async () => {
    await saved(1, { kind: 'registration', expires: '2027-06-14' })
    for (const expires of ['2027-06-14', '2026-06-14']) {
      const res = await renew(1, { kind: 'registration', expires, file: PDF })
      expect(res.status).toBe(400)
      expect(await fieldsOf(res)).toEqual({ expires: 'Enter a date after Jun 14, 2027.' })
    }
    await saved(1, { kind: 'inspection', expires: '2026-06' })
    await saved(2, { kind: 'registration', expires: '2027-06-14' })
    expect(await rowCount()).toBe(3)
    expect(await objects()).toEqual([])
  })

  it('returns 400 and removes the file when the same save lands twice at once', async () => {
    const res = await renew(
      1,
      { kind: 'registration', expires: '2027-06-14', file: PDF },
      afterPut("INSERT INTO renewals (vehicle_id, kind, expires_on) VALUES (1, 'registration', '2027-06-14')"),
    )
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toEqual({ expires: 'Enter a date after Jun 14, 2027.' })
    expect(await rowCount()).toBe(1)
    expect(await objects()).toEqual([])
  })

  it('returns 500 and removes the file when the row fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await renew(
      1,
      { kind: 'registration', expires: '2027-06-14', file: PDF },
      afterPut('DROP TABLE renewals'),
    )
    expect(res.status).toBe(500)
    expect(await objects()).toEqual([])
  })

  it('rejects bad input and stores nothing', async () => {
    const res = await renew(1, {
      kind: 'registration',
      expires: '2027-06-14',
      file: bytes('hello'),
    })
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toEqual({ file: FILE_MESSAGES.type })
    expect((await renew(1, {})).status).toBe(400)
    const json = await app.request('/api/vehicles/1/renewals', { method: 'POST', body: '{}' }, env)
    expect(json.status).toBe(400)
    expect(await rowCount()).toBe(0)
    expect(await objects()).toEqual([])
  })

  it('returns 413 for an oversized body and 404 for an unknown vehicle', async () => {
    const big = await app.request(
      '/api/vehicles/1/renewals',
      { method: 'POST', body: 'x', headers: { 'Content-Length': String(11 * 1024 * 1024) } },
      env,
    )
    expect(big.status).toBe(413)
    for (const id of ['999', 'x']) {
      expect((await renew(id, { kind: 'registration', expires: '2027-06-14' })).status).toBe(404)
    }
  })
})

describe('DELETE /api/renewals/:id', () => {
  it('removes the entry and file, and falls back to the previous date', async () => {
    await saved(1, { kind: 'registration', expires: '2026-06-14' })
    const typo = await saved(1, { kind: 'registration', expires: '2072-06-14', file: PDF })
    expect((await remove(typo.id)).status).toBe(204)
    expect((await detail(1)).renewals[0]).toMatchObject({ current: { expiresOn: '2026-06-14' }, history: [] })
    expect(await objects()).toEqual([])
    for (const id of [typo.id, 'x']) expect((await remove(id)).status).toBe(404)
  })

  it('still succeeds when the file cannot be deleted', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { id } = await saved(1, { kind: 'registration', expires: '2027-06-14', file: PDF })
    const res = await remove(id, withBucket({ delete: () => Promise.reject(new Error('R2 down')) }))
    expect(res.status).toBe(204)
    expect(await rowCount()).toBe(0)
    expect(logged).toHaveBeenCalledOnce()
  })
})

describe('GET /api/renewals/:id/file', () => {
  const get = (id: number | string) => app.request(`/api/renewals/${id}/file`, {}, env)

  it('serves the file with safe headers', async () => {
    const image = await saved(1, { kind: 'registration', expires: '2027-06-14', file: JPEG })
    const res = await get(image.id)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/jpeg')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(res.headers.get('Content-Security-Policy')).toBe('sandbox')
    expect(res.headers.get('Cache-Control')).toBe('private, max-age=3600')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPEG)

    const pdf = await saved(2, { kind: 'registration', expires: '2027-06-14', file: PDF })
    const pdfRes = await get(pdf.id)
    expect(pdfRes.headers.get('Content-Type')).toBe('application/pdf')
    expect(pdfRes.headers.get('Content-Security-Policy')).toBeNull()
    await pdfRes.arrayBuffer()
  })

  it('returns 404 without a file, object, or entry', async () => {
    const bare = await saved(1, { kind: 'registration', expires: '2027-06-14' })
    const lost = await saved(1, { kind: 'inspection', expires: '2027-06', file: PDF })
    await env.RECEIPTS.delete((await objects())[0].key)
    for (const id of [bare.id, lost.id, 999, 'x']) expect((await get(id)).status).toBe(404)
  })
})
