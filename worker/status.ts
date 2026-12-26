import { and, asc, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import type { DueItemView, MileageSummary, OtherMaintenanceView, ScheduleItemView, Vehicle } from '../shared/api'
import { estimateMileage, fillMissingMileage, type Reading } from '../shared/mileage'
import { buildRenewalViews, nextExpiration } from '../shared/renewals'
import { computeDue, computeStatus, countAttention, resolveLastDone, type ServicePoint } from '../shared/schedule'
import { pickNextDue } from '../shared/scheduleView'
import {
  dueItems,
  minderLogs,
  odometerLogs,
  renewals,
  scheduleItems,
  serviceItems,
  serviceRecords,
  services,
  vehicles,
} from './db/schema'
import type { Db } from './http'
import { groupDueItems, mergeMinderStatus } from './minder'

const itemColumns = {
  id: scheduleItems.id,
  vehicleId: scheduleItems.vehicleId,
  serviceId: scheduleItems.serviceId,
  serviceName: services.name,
  intervalMiles: scheduleItems.intervalMiles,
  intervalMonths: scheduleItems.intervalMonths,
  baselineDate: scheduleItems.baselineDate,
  baselineOdometer: scheduleItems.baselineOdometer,
}

type ItemRow = {
  id: number
  vehicleId: number
  serviceId: number
  serviceName: string
  intervalMiles: number | null
  intervalMonths: number | null
  baselineDate: string | null
  baselineOdometer: number | null
}

function toItemView(
  row: ItemRow,
  records: ServicePoint[],
  today: string,
  currentMiles: number | null,
): ScheduleItemView {
  const lastDone = resolveLastDone(row, records)
  const due = computeDue({ ...row, ...lastDone })
  return {
    id: row.id,
    serviceName: row.serviceName,
    intervalMiles: row.intervalMiles,
    intervalMonths: row.intervalMonths,
    baselineDate: row.baselineDate,
    baselineOdometer: row.baselineOdometer,
    ...lastDone,
    needsMileageRecordId: row.intervalMiles === null ? null : lastDone.needsMileageRecordId,
    ...due,
    status: computeStatus(due, today, currentMiles),
    minderSince: null,
  }
}

function selectItems(db: Db) {
  return db
    .select(itemColumns)
    .from(scheduleItems)
    .innerJoin(services, eq(services.id, scheduleItems.serviceId))
}

/** Records per vehicle and matched service. */
async function recordsByVehicleService(db: Db, vehicleIds: number[]) {
  const rows = vehicleIds.length
    ? await db
        .select({
          vehicleId: serviceRecords.vehicleId,
          serviceId: serviceItems.serviceId,
          id: serviceRecords.id,
          date: serviceRecords.date,
          odometer: serviceRecords.odometer,
        })
        .from(serviceItems)
        .innerJoin(serviceRecords, eq(serviceRecords.id, serviceItems.serviceRecordId))
        .where(and(inArray(serviceRecords.vehicleId, vehicleIds), isNotNull(serviceItems.serviceId)))
    : []
  const map = new Map<string, ServicePoint[]>()
  for (const { vehicleId, serviceId, ...record } of rows) {
    const key = `${vehicleId}:${serviceId}`
    const records = map.get(key)
    if (records) records.push(record)
    else map.set(key, [record])
  }
  return map
}

/** When the vehicle last had each service that has no interval. */
export async function otherMaintenance(db: Db, vehicleId: number): Promise<OtherMaintenanceView[]> {
  const list = await db
    .select({ serviceId: services.id, serviceName: services.name })
    .from(services)
    .where(eq(services.kind, 'other'))
    .orderBy(asc(services.name))
  const records = await db
    .select({
      serviceId: serviceItems.serviceId,
      recordId: serviceRecords.id,
      date: serviceRecords.date,
      odometer: serviceRecords.odometer,
    })
    .from(serviceItems)
    .innerJoin(serviceRecords, eq(serviceRecords.id, serviceItems.serviceRecordId))
    .innerJoin(services, eq(services.id, serviceItems.serviceId))
    .where(and(eq(serviceRecords.vehicleId, vehicleId), eq(services.kind, 'other')))
    .orderBy(desc(serviceRecords.date), desc(serviceRecords.id))
  return list.map((service) => {
    const newest = records.find((r) => r.serviceId === service.serviceId)
    return {
      ...service,
      lastDone: newest ? { recordId: newest.recordId, date: newest.date, odometer: newest.odometer } : null,
    }
  })
}

async function readingsByVehicle(db: Db, vehicleIds: number[]) {
  const rows = vehicleIds.length
    ? await db
        .select({
          vehicleId: odometerLogs.vehicleId,
          date: odometerLogs.date,
          odometer: odometerLogs.odometer,
        })
        .from(odometerLogs)
        .where(inArray(odometerLogs.vehicleId, vehicleIds))
    : []
  return new Map<number, Reading[]>(
    vehicleIds.map((id) => [id, rows.filter((r) => r.vehicleId === id)]),
  )
}

export async function mileageByVehicle(db: Db, vehicleIds: number[], today: string) {
  const readings = await readingsByVehicle(db, vehicleIds)
  return new Map<number, MileageSummary | null>(
    vehicleIds.map((id) => [id, estimateMileage(readings.get(id)!, today)]),
  )
}

/** Due items with their log and service, open or closed; filter with `isOpen`. */
export function selectDueItems(db: Db) {
  return db
    .select({
      id: dueItems.id,
      vehicleId: minderLogs.vehicleId,
      serviceId: dueItems.serviceId,
      serviceName: services.name,
      logId: minderLogs.id,
      code: minderLogs.code,
      loggedAt: minderLogs.loggedAt,
    })
    .from(dueItems)
    .innerJoin(minderLogs, eq(minderLogs.id, dueItems.minderLogId))
    .innerJoin(services, eq(services.id, dueItems.serviceId))
}

export const isOpen = isNull(dueItems.closedByServiceItemId)

async function dueItemsByVehicle(db: Db, vehicleIds: number[]) {
  const rows = vehicleIds.length
    ? await selectDueItems(db).where(and(inArray(minderLogs.vehicleId, vehicleIds), isOpen))
    : []
  return new Map<number, DueItemView[]>(
    vehicleIds.map((id) => [id, groupDueItems(rows.filter((r) => r.vehicleId === id))]),
  )
}

async function renewalsByVehicle(db: Db, vehicleIds: number[], today: string) {
  const rows = vehicleIds.length
    ? await db.select().from(renewals).where(inArray(renewals.vehicleId, vehicleIds))
    : []
  return new Map(
    vehicleIds.map((id) => [
      id,
      buildRenewalViews(
        rows
          .filter((r) => r.vehicleId === id)
          .map((r) => ({
            id: r.id,
            kind: r.kind,
            expiresOn: r.expiresOn,
            costCents: r.costCents,
            hasFile: r.r2Key !== null,
          })),
        today,
      ),
    ]),
  )
}

export const vehicleColumns = {
  id: vehicles.id,
  name: vehicles.name,
  scheduleModel: vehicles.scheduleModel,
}

export type VehicleRow = { id: number; name: string; scheduleModel: Vehicle['scheduleModel'] }

/** Schedule items, leftover Minder items, renewals, and attention counts per vehicle. */
export async function statusByVehicle(db: Db, rows: VehicleRow[], today: string) {
  const ids = rows.map((v) => v.id)
  const items = ids.length
    ? await selectItems(db)
        .where(inArray(scheduleItems.vehicleId, ids))
        .orderBy(asc(services.name))
    : []
  const readings = await readingsByVehicle(db, ids)
  const records = await recordsByVehicleService(db, ids)
  const due = await dueItemsByVehicle(
    db,
    rows.filter((v) => v.scheduleModel === 'minder').map((v) => v.id),
  )
  const renewalViews = await renewalsByVehicle(db, ids, today)
  return new Map(
    rows.map((v) => {
      const vehicleReadings = readings.get(v.id)!
      const vehicleMileage = estimateMileage(vehicleReadings, today)
      const views = items
        .filter((i) => i.vehicleId === v.id)
        .map((i) =>
          toItemView(
            i,
            fillMissingMileage(records.get(`${i.vehicleId}:${i.serviceId}`) ?? [], vehicleReadings),
            today,
            vehicleMileage?.estimate ?? null,
          ),
        )
      const merged = mergeMinderStatus(views, due.get(v.id) ?? [])
      const vehicleRenewals = renewalViews.get(v.id)!
      const vehicle: Vehicle = {
        ...v,
        mileage: vehicleMileage,
        attention: countAttention(
          [...merged.items, ...merged.dueItems, ...vehicleRenewals].map((i) => i.status),
        ),
        nextDue: pickNextDue(merged.items, merged.dueItems, vehicleMileage?.estimate ?? null, today),
        nextExpiration: nextExpiration(vehicleRenewals),
      }
      return [v.id, { vehicle, ...merged, renewals: vehicleRenewals }]
    }),
  )
}
