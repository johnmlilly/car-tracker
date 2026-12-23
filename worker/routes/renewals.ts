import { and, desc, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import { Hono } from 'hono'
import type { ErrorResponse, RenewalEntry } from '../../shared/api'
import { formatDate } from '../../shared/format'
import { renewals } from '../db/schema'
import { findVehicle, isUniqueViolation, notFound, parseId } from '../http'
import { EXTENSIONS, FILE_MESSAGES, fileHeaders, MAX_BODY_BYTES } from '../receipt'
import { parseRenewalInput } from '../renewal'

export const renewalRoutes = new Hono<{ Bindings: Env }>()

const VEHICLE_NOT_FOUND = 'Vehicle not found'
const RENEWAL_NOT_FOUND = 'Renewal not found'
const FILE_NOT_FOUND = 'File not found'

renewalRoutes.post('/vehicles/:id/renewals', async (c) => {
  const vehicleId = parseId(c.req.param('id'))
  if (vehicleId === null) return c.json(notFound(VEHICLE_NOT_FOUND), 404)
  if (Number(c.req.header('Content-Length')) > MAX_BODY_BYTES) {
    return c.json<ErrorResponse>({ error: { message: FILE_MESSAGES.size } }, 413)
  }

  const db = drizzle(c.env.DB)
  if (!(await findVehicle(db, vehicleId))) return c.json(notFound(VEHICLE_NOT_FOUND), 404)

  const invalid = (fields: Record<string, string>) =>
    c.json<ErrorResponse>({ error: { message: 'Invalid renewal', fields } }, 400)
  const parsed = await parseRenewalInput(await c.req.parseBody().catch(() => ({})))
  if (!parsed.ok) return invalid(parsed.fields)
  const { kind, expiresOn, costCents, upload } = parsed.value

  const notAfter = (current: string) =>
    invalid({ expires: `Enter a date after ${formatDate(current)}.` })
  const [current] = await db
    .select({ expiresOn: renewals.expiresOn })
    .from(renewals)
    .where(and(eq(renewals.vehicleId, vehicleId), eq(renewals.kind, kind)))
    .orderBy(desc(renewals.expiresOn))
    .limit(1)
  if (current && expiresOn <= current.expiresOn) return notAfter(current.expiresOn)

  // As for receipts: object first, so a row never points at a missing file.
  const r2Key = upload && `renewals/${crypto.randomUUID()}.${EXTENSIONS[upload.contentType]}`
  if (upload && r2Key) {
    await c.env.RECEIPTS.put(r2Key, await upload.file.arrayBuffer(), {
      httpMetadata: { contentType: upload.contentType },
    })
  }
  let id: number
  try {
    ;[{ id }] = await db
      .insert(renewals)
      .values({ vehicleId, kind, expiresOn, costCents, r2Key, contentType: upload?.contentType })
      .returning({ id: renewals.id })
  } catch (err) {
    if (r2Key) {
      await c.env.RECEIPTS.delete(r2Key).catch((cleanupErr: unknown) => console.error(cleanupErr))
    }
    // The same save landed twice at once; the first one won.
    if (isUniqueViolation(err)) return notAfter(expiresOn)
    throw err
  }
  return c.json<RenewalEntry>({ id, expiresOn, costCents, hasFile: upload !== null }, 201)
})

renewalRoutes.delete('/renewals/:id', async (c) => {
  const id = parseId(c.req.param('id'))
  if (id === null) return c.json(notFound(RENEWAL_NOT_FOUND), 404)

  const [deleted] = await drizzle(c.env.DB)
    .delete(renewals)
    .where(eq(renewals.id, id))
    .returning({ r2Key: renewals.r2Key })
  if (!deleted) return c.json(notFound(RENEWAL_NOT_FOUND), 404)
  // The entry is already gone, so a leftover object is not a failed delete.
  if (deleted.r2Key) {
    await c.env.RECEIPTS.delete(deleted.r2Key).catch((err: unknown) => console.error(err))
  }
  return c.body(null, 204)
})

renewalRoutes.get('/renewals/:id/file', async (c) => {
  const id = parseId(c.req.param('id'))
  if (id === null) return c.json(notFound(RENEWAL_NOT_FOUND), 404)

  const [row] = await drizzle(c.env.DB)
    .select({ r2Key: renewals.r2Key, contentType: renewals.contentType })
    .from(renewals)
    .where(eq(renewals.id, id))
  if (!row) return c.json(notFound(RENEWAL_NOT_FOUND), 404)
  if (row.r2Key === null || row.contentType === null) return c.json(notFound(FILE_NOT_FOUND), 404)

  const object = await c.env.RECEIPTS.get(row.r2Key)
  if (!object) return c.json(notFound(FILE_NOT_FOUND), 404)
  return c.body(object.body, 200, fileHeaders(row.contentType))
})
