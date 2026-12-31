import { asc, inArray } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import type { DueItemView, RenewalView, ScheduleItemView, Vehicle } from '../shared/api'
import { formatExpiration, RENEWAL_LABELS } from '../shared/format'
import { daysBetween, todayInEastern } from '../shared/schedule'
import { describeCountdown, dueServices, gridEntries } from '../shared/scheduleView'
import { sentReminders, vehicles } from './db/schema'
import { statusByVehicle, vehicleColumns } from './status'

const SEND_HOUR = 8
const RESEND_URL = 'https://api.resend.com/emails'

export interface VehicleStatus {
  vehicle: Vehicle
  items: ScheduleItemView[]
  dueItems: DueItemView[]
  renewals: RenewalView[]
}

export interface AttentionItem {
  /** Identifies the item across runs, so the owner isn't told the same thing twice. */
  key: string
  status: 'soon' | 'overdue'
  /** e.g. "2019 Toyota Corolla: Tire rotation, 340 mi overdue". */
  line: string
}

export interface Email {
  subject: string
  text: string
}

export interface Reminder {
  email: Email
  /** Every item the email mentions. */
  items: AttentionItem[]
}

/** The status last emailed for each item key. */
export type SentStatuses = ReadonlyMap<string, AttentionItem['status']>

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

function section(title: string, items: AttentionItem[]): string | null {
  return items.length ? [title, ...items.map(({ line }) => `- ${line}`)].join('\n') : null
}

/**
 * The reminder for `today`, or null when there is nothing to say. Monday's digest lists
 * everything soon or overdue, and goes out only when something is overdue or newly soon.
 * Other days list only what is newly overdue.
 */
export function planReminder(
  attention: AttentionItem[],
  sent: SentStatuses,
  today: string,
): Reminder | null {
  const isNew = (item: AttentionItem) => sent.get(item.key) !== item.status
  const overdue = attention.filter((item) => item.status === 'overdue')

  if (isMonday(today)) {
    const soon = attention.filter((item) => item.status === 'soon')
    if (overdue.length === 0 && !soon.some(isNew)) return null
    const counts = [overdue.length && `${overdue.length} overdue`, soon.length && `${soon.length} due soon`]
    const sections = [section('Overdue', overdue), section('Due soon', soon)]
    return {
      email: {
        subject: `Car maintenance: ${counts.filter(Boolean).join(', ')}`,
        text: `${sections.filter(Boolean).join('\n\n')}\n`,
      },
      items: attention,
    }
  }

  const fresh = overdue.filter(isNew)
  if (fresh.length === 0) return null
  return {
    email: {
      subject: `Car maintenance: ${fresh.length} newly overdue`,
      text: `${section('Newly overdue', fresh)}\n`,
    },
    items: fresh,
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
  const statuses = await statusByVehicle(db, rows, today)
  const attention = [...statuses.values()].flatMap((status) => attentionItems(status, today))

  // Forget items whose status changed, so the same status counts as new next time.
  const current = new Map(attention.map((item) => [item.key, item.status]))
  const saved = await db.select().from(sentReminders)
  const changed = saved.filter((row) => current.get(row.itemKey) !== row.status).map((row) => row.itemKey)
  if (changed.length) await db.delete(sentReminders).where(inArray(sentReminders.itemKey, changed))

  const sent = new Map(saved.map((row) => [row.itemKey, row.status]))
  const reminder = planReminder(attention, sent, today)
  if (!reminder) return
  await sendEmail(env, reminder.email, today)

  const unsaved = reminder.items.filter((item) => sent.get(item.key) !== item.status)
  if (unsaved.length) {
    await db
      .insert(sentReminders)
      .values(unsaved.map(({ key, status }) => ({ itemKey: key, status, sentOn: today })))
      .onConflictDoNothing()
  }
}
