import { and, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import type { ServiceRecordInput } from '../shared/api'
import { dueItems, minderLogs, odometerLogs, serviceItems, serviceRecords, services } from './db/schema'
import type { Db } from './http'
import { findConflict } from './odometer'
import {
  type ClosedDueRow,
  type CoveringItem,
  planClosures,
  reassignClosures,
  selectDueItemsToClose,
} from './serviceRecord'
import { isOpen, selectDueItems } from './status'

export interface ServiceRecordSource {
  source: 'manual' | 'receipt'
  receiptId?: number | null
  minderCode?: string | null
}

type Statements = [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]

export type PreparedWrite =
  | { ok: true; statements: Statements }
  | { ok: false; fields: Record<string, string> }

/**
 * Field messages for a parsed record that doesn't fit the database: unknown
 * services, or an odometer that conflicts with the vehicle's other readings.
 * `editingId` leaves out that record's own reading.
 */
async function databaseErrors(
  db: Db,
  vehicleId: number,
  input: ServiceRecordInput,
  editingId?: number,
): Promise<Record<string, string>> {
  const known = new Set((await db.select({ id: services.id }).from(services)).map((s) => s.id))
  const fields: Record<string, string> = {}
  input.items.forEach((item, index) => {
    if (item.serviceId !== null && !known.has(item.serviceId)) {
      fields[`items.${index}.serviceId`] = 'Pick a service from the list.'
    }
  })

  if (input.odometer !== null) {
    const existing = await db
      .select({ date: odometerLogs.date, odometer: odometerLogs.odometer })
      .from(odometerLogs)
      .where(
        and(
          eq(odometerLogs.vehicleId, vehicleId),
          // Manual readings have no record id, and NULL <> id is not true in SQL.
          editingId === undefined
            ? undefined
            : or(isNull(odometerLogs.serviceRecordId), ne(odometerLogs.serviceRecordId, editingId)),
        ),
      )
    const conflict = findConflict(existing, { date: input.date, odometer: input.odometer })
    if (conflict) fields.odometer = conflict
  }
  return fields
}

const openDueItems = (db: Db, vehicleId: number) =>
  selectDueItems(db).where(and(eq(minderLogs.vehicleId, vehicleId), isOpen))

/** Inserts a record's lines and odometer reading, then closes `toClose` with its lines. */
function writeDetails(
  db: Db,
  vehicleId: number,
  recordId: SQL<number>,
  input: ServiceRecordInput,
  toClose: number[],
): BatchItem<'sqlite'>[] {
  const statements: BatchItem<'sqlite'>[] = [
    db.insert(serviceItems).values(
      input.items.map(({ description, serviceId, amountCents }) => ({
        description,
        serviceId,
        amountCents,
        serviceRecordId: recordId,
      })),
    ),
  ]
  if (input.odometer !== null) {
    statements.push(
      db.insert(odometerLogs).values({
        vehicleId,
        date: input.date,
        odometer: input.odometer,
        source: 'record',
        serviceRecordId: recordId,
      }),
    )
  }
  if (toClose.length > 0) {
    statements.push(
      db
        .update(dueItems)
        .set({
          closedByServiceItemId: sql`(SELECT min(${serviceItems.id}) FROM ${serviceItems} WHERE ${serviceItems.serviceRecordId} = ${recordId} AND ${serviceItems.serviceId} = ${dueItems.serviceId})`,
        })
        .where(and(inArray(dueItems.id, toClose), isNull(dueItems.closedByServiceItemId))),
    )
  }
  return statements
}

/**
 * Checks a parsed record against the database and builds the batch that writes
 * it: the record, its lines, its odometer reading, and the Minder items it
 * closes. Run the statements in one batch, which D1 executes as one transaction.
 */
export async function prepareServiceRecordInsert(
  db: Db,
  vehicleId: number,
  input: ServiceRecordInput,
  origin: ServiceRecordSource,
): Promise<PreparedWrite> {
  const fields = await databaseErrors(db, vehicleId, input)
  if (Object.keys(fields).length > 0) return { ok: false, fields }

  const openRows = await openDueItems(db, vehicleId)
  const toClose = selectDueItemsToClose(
    openRows,
    input.items.map((i) => i.serviceId),
    input.date,
  )

  // One batch is one transaction, so max(id) is the record inserted first.
  const recordId = sql<number>`(SELECT max(${serviceRecords.id}) FROM ${serviceRecords})`
  return {
    ok: true,
    statements: [
      db.insert(serviceRecords).values({
        vehicleId,
        date: input.date,
        odometer: input.odometer,
        shop: input.shop,
        totalCents: input.totalCents,
        source: origin.source,
        receiptId: origin.receiptId ?? null,
        minderCode: origin.minderCode ?? null,
      }),
      ...writeDetails(db, vehicleId, recordId, input, toClose),
    ],
  }
}

/** Minder items the record closed, and other records' lines that could take them over. */
async function loadClosures(
  db: Db,
  record: { id: number; vehicleId: number },
): Promise<{ closed: ClosedDueRow[]; others: CoveringItem[] }> {
  const closed = await db
    .select({ id: dueItems.id, serviceId: dueItems.serviceId, loggedAt: minderLogs.loggedAt })
    .from(dueItems)
    .innerJoin(serviceItems, eq(serviceItems.id, dueItems.closedByServiceItemId))
    .innerJoin(minderLogs, eq(minderLogs.id, dueItems.minderLogId))
    .where(eq(serviceItems.serviceRecordId, record.id))
  if (closed.length === 0) return { closed, others: [] }
  const others = await db
    .select({ id: serviceItems.id, serviceId: serviceItems.serviceId, date: serviceRecords.date })
    .from(serviceItems)
    .innerJoin(serviceRecords, eq(serviceRecords.id, serviceItems.serviceRecordId))
    .where(
      and(
        eq(serviceRecords.vehicleId, record.vehicleId),
        ne(serviceRecords.id, record.id),
        isNotNull(serviceItems.serviceId),
      ),
    )
  return { closed, others: others.map((o) => ({ ...o, serviceId: o.serviceId! })) }
}

/**
 * Removes a record's lines and reading in FK-safe order: release every Minder
 * item it closed, hand `released` ones to other records that cover them, then
 * delete the children.
 */
function clearDetails(
  db: Db,
  recordId: number,
  released: ClosedDueRow[],
  others: CoveringItem[],
): Statements {
  const itemIds = db
    .select({ id: serviceItems.id })
    .from(serviceItems)
    .where(eq(serviceItems.serviceRecordId, recordId))
  return [
    db
      .update(dueItems)
      .set({ closedByServiceItemId: null })
      .where(inArray(dueItems.closedByServiceItemId, itemIds)),
    ...reassignClosures(released, others).map((r) =>
      db
        .update(dueItems)
        .set({ closedByServiceItemId: r.closedByServiceItemId })
        .where(and(eq(dueItems.id, r.dueItemId), isNull(dueItems.closedByServiceItemId))),
    ),
    db.delete(odometerLogs).where(eq(odometerLogs.serviceRecordId, recordId)),
    db.delete(serviceItems).where(eq(serviceItems.serviceRecordId, recordId)),
  ]
}

/** Builds the statements that clear a record's children before the record is deleted. */
export async function prepareDetailsDelete(
  db: Db,
  record: { id: number; vehicleId: number },
): Promise<Statements> {
  const { closed, others } = await loadClosures(db, record)
  return clearDetails(db, record.id, closed, others)
}

/**
 * Checks an edited record against the database and builds the batch that saves
 * it: the changed fields, replaced lines and odometer reading, and the Minder
 * items it now closes, hands over, or reopens.
 */
export async function prepareServiceRecordUpdate(
  db: Db,
  record: { id: number; vehicleId: number; date: string },
  input: ServiceRecordInput,
): Promise<PreparedWrite> {
  const { id, vehicleId } = record
  const fields = await databaseErrors(db, vehicleId, input, id)
  if (Object.keys(fields).length > 0) return { ok: false, fields }

  const { closed, others } = await loadClosures(db, record)
  const openRows = await openDueItems(db, vehicleId)
  const oldLines = await db
    .select({ serviceId: serviceItems.serviceId })
    .from(serviceItems)
    .where(eq(serviceItems.serviceRecordId, id))
  const { close, released } = planClosures(
    closed,
    openRows,
    { date: record.date, serviceIds: oldLines.map((l) => l.serviceId) },
    { date: input.date, serviceIds: input.items.map((i) => i.serviceId) },
  )

  // Inlined, not bound: a bound id per line would pass D1's 100-parameter cap at 30 lines.
  const recordId = sql<number>`${sql.raw(String(id))}`
  return {
    ok: true,
    statements: [
      ...clearDetails(db, id, released, others),
      db
        .update(serviceRecords)
        .set({
          date: input.date,
          odometer: input.odometer,
          shop: input.shop,
          totalCents: input.totalCents,
        })
        .where(eq(serviceRecords.id, id)),
      ...writeDetails(db, vehicleId, recordId, input, close),
    ],
  }
}
