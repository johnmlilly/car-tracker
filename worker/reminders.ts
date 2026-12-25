import { asc, inArray } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import type { DueItemView, RenewalView, ScheduleItemView, Vehicle } from '../shared/api'
import { formatDate, formatExpiration, RENEWAL_LABELS } from '../shared/format'
import { daysBetween, todayInEastern } from '../shared/schedule'
import { describeCountdown, dueServices, gridEntries } from '../shared/scheduleView'
import { overdueAlerts, vehicles } from './db/schema'
import { statusByVehicle, vehicleColumns } from './status'

const SEND_HOUR = 8
const STALE_READING_DAYS = 30
const RESEND_URL = 'https://api.resend.com/emails'

export interface VehicleStatus {
  vehicle: Vehicle
  items: ScheduleItemView[]
  dueItems: DueItemView[]
  renewals: RenewalView[]
}

export interface AttentionItem {
  /** Identifies the item across runs, so an overdue one is alerted once. */
  key: string
  status: 'soon' | 'overdue'
  /** e.g. "2019 Toyota Corolla: Tire rotation, 340 mi overdue". */
  line: string
}

export interface Email {
  subject: string
  text: string
}

/** Whether `now` falls in the 8:00 am hour in America/New_York. */
export function isSendTime(now: Date): boolean {
  const hour = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(now)
  return Number(hour) === SEND_HOUR
}

function isMonday(isoDate: string): boolean {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay() === 1
}

/** Everything soon or overdue on one vehicle: services by urgency, then renewals. */
export function attentionItems(status: VehicleStatus, today: string): AttentionItem[] {
  const { vehicle, items, dueItems, renewals } = status
  const entries = gridEntries(items, dueItems, vehicle.mileage?.estimate ?? null, today)
  const services = dueServices(entries).map(({ serviceName, status, detail }) => ({
    key: `${vehicle.id}:service:${serviceName}`,
    status,
    line: `${vehicle.name}: ${serviceName}, ${detail}`,
  }))
  const expirations = renewals.flatMap(({ kind, status, current }) => {
    if (!current || (status !== 'soon' && status !== 'overdue')) return []
    const { value, unit } = describeCountdown({
      kind: 'days',
      remaining: daysBetween(today, current.expiresOn),
    })
    const verb = status === 'overdue' ? 'expired' : 'expires'
    return [
      {
        key: `${vehicle.id}:renewal:${kind}`,
        status,
        line: `${vehicle.name}: ${RENEWAL_LABELS[kind]}, ${value} ${unit} (${verb} ${formatExpiration(kind, current.expiresOn)})`,
      },
    ]
  })
  return [...services, ...expirations]
}

function staleReadings(statuses: VehicleStatus[], today: string): string[] {
  return statuses.flatMap(({ vehicle: { name, mileage } }) => {
    const days = mileage ? daysBetween(mileage.latest.date, today) : 0
    if (!mileage || days <= STALE_READING_DAYS) return []
    return [`${name}: last reading ${days} days ago (${formatDate(mileage.latest.date)})`]
  })
}

function section(title: string, lines: string[]): string | null {
  return lines.length ? [title, ...lines.map((line) => `- ${line}`)].join('\n') : null
}

/**
 * The email for `today`, or null when there is nothing to say. Monday's digest lists
 * everything soon or overdue; other days list only overdue items not in `alerted`.
 */
export function planReminder(
  statuses: VehicleStatus[],
  alerted: ReadonlySet<string>,
  today: string,
): Email | null {
  const attention = statuses.flatMap((status) => attentionItems(status, today))
  const overdue = attention.filter((item) => item.status === 'overdue')

  if (isMonday(today)) {
    if (attention.length === 0) return null
    const soon = attention.filter((item) => item.status === 'soon')
    const counts = [overdue.length && `${overdue.length} overdue`, soon.length && `${soon.length} due soon`]
    const sections = [
      section('Overdue', overdue.map((item) => item.line)),
      section('Due soon', soon.map((item) => item.line)),
      section('Log the odometer to keep estimates accurate', staleReadings(statuses, today)),
    ]
    return {
      subject: `Car maintenance: ${counts.filter(Boolean).join(', ')}`,
      text: `${sections.filter(Boolean).join('\n\n')}\n`,
    }
  }

  const fresh = overdue.filter((item) => !alerted.has(item.key))
  if (fresh.length === 0) return null
  return {
    subject: `Car maintenance: ${fresh.length} newly overdue`,
    text: `${section('Newly overdue', fresh.map((item) => item.line))}\n`,
  }
}

/** Sends through Resend; throws unless it accepts the email. `today` keeps one day's sends to one. */
async function sendEmail(env: Env, { subject, text }: Email, today: string): Promise<void> {
  for (const name of ['RESEND_API_KEY', 'REMINDER_TO', 'REMINDER_FROM'] as const) {
    if (!env[name]) throw new Error(`${name} is not set`)
  }
  const res = await fetch(RESEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `car-tracker-${today}`,
      // Workers send none by default, and some APIs turn such requests away.
      'User-Agent': 'car-tracker',
    },
    body: JSON.stringify({ from: env.REMINDER_FROM, to: env.REMINDER_TO, subject, text }),
  })
  if (!res.ok) {
    // Only the error name: Resend's message can include the recipient's address.
    const body = await res.json<{ name?: unknown }>().catch(() => null)
    throw new Error(`Resend refused the reminder: ${res.status} ${String(body?.name ?? 'unknown')}`)
  }
}

/** The daily reminder run. Does nothing unless `now` is in the 8:00 am Eastern hour. */
export async function runReminders(env: Env, now: Date): Promise<void> {
  if (!isSendTime(now)) return

  const db = drizzle(env.DB)
  const today = todayInEastern(now)
  const rows = await db.select(vehicleColumns).from(vehicles).orderBy(asc(vehicles.id))
  const statuses = [...(await statusByVehicle(db, rows, today)).values()]
  const overdue = statuses
    .flatMap((status) => attentionItems(status, today))
    .filter((item) => item.status === 'overdue')
    .map((item) => item.key)

  const saved = (await db.select().from(overdueAlerts)).map((row) => row.itemKey)
  const cleared = saved.filter((key) => !overdue.includes(key))
  if (cleared.length) await db.delete(overdueAlerts).where(inArray(overdueAlerts.itemKey, cleared))

  const email = planReminder(statuses, new Set(saved), today)
  if (!email) return
  await sendEmail(env, email, today)

  // Either kind of email covers every overdue item that wasn't already saved.
  const fresh = overdue.filter((key) => !saved.includes(key))
  if (fresh.length) {
    await db
      .insert(overdueAlerts)
      .values(fresh.map((itemKey) => ({ itemKey, alertedOn: today })))
      .onConflictDoNothing()
  }
}
