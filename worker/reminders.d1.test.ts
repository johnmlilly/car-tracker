import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runReminders } from './reminders'
import { startPlatform } from './test/platform'

// 8:00 am Eastern in standard time. Dec 28, 2026 is a Monday.
const at = (day: string) => new Date(`${day}T13:00:00Z`)
const TO = 'owner@example.com'

let env: Env
let dispose: () => Promise<void>
let respond: () => Response
const send = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => respond())

beforeEach(async () => {
  const platform = await startPlatform()
  dispose = platform.dispose
  env = { ...platform.env, RESEND_API_KEY: 'test-key', REMINDER_TO: TO }
  respond = () => Response.json({ id: 'email-1' })
  send.mockClear()
  vi.stubGlobal('fetch', send)
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await dispose()
})

const expire = (kind: string, date: string) =>
  env.DB.prepare('INSERT INTO renewals (vehicle_id, kind, expires_on) VALUES (2, ?, ?)').bind(kind, date).run()
const sentRows = async () => (await env.DB.prepare('SELECT * FROM sent_reminders ORDER BY item_key').all()).results
const subjects = () => send.mock.calls.map(([, init]) => JSON.parse(init.body as string).subject)

describe('runReminders', () => {
  it('alerts once, the morning after an item expires', async () => {
    await expire('registration', '2026-12-29')
    await runReminders(env, at('2026-12-29'))
    expect(send).not.toHaveBeenCalled()

    await runReminders(env, at('2026-12-30'))
    await runReminders(env, at('2026-12-31'))
    expect(send).toHaveBeenCalledTimes(1)
    const [url, init] = send.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer test-key',
      'Idempotency-Key': 'car-tracker-2026-12-30',
    })
    expect(JSON.parse(init.body as string)).toEqual({
      from: env.REMINDER_FROM,
      to: TO,
      subject: 'Car maintenance: 1 newly overdue',
      text: 'Newly overdue\n- 2019 Toyota Corolla: Registration, 1 day overdue (expired Dec 29, 2026)\n',
    })
    expect(await sentRows()).toEqual([{ item_key: '2:renewal:registration', status: 'overdue', sent_on: '2026-12-30' }])
  })

  it('does not repeat the digest on Tuesday, and sends it again the next Monday', async () => {
    await expire('registration', '2026-12-01')
    for (const day of ['2026-12-28', '2026-12-29', '2027-01-04']) await runReminders(env, at(day))
    expect(subjects()).toEqual(['Car maintenance: 1 overdue', 'Car maintenance: 1 overdue'])
  })

  it('sends due soon once, then an alert when it expires, then every Monday', async () => {
    await expire('registration', '2027-01-12')
    const sentOn: string[] = []
    for (const day of ['2026-12-28', '2026-12-29', '2027-01-04', '2027-01-11', '2027-01-13', '2027-01-14', '2027-01-18']) {
      const before = send.mock.calls.length
      await runReminders(env, at(day))
      if (send.mock.calls.length > before) sentOn.push(day)
    }
    expect(sentOn).toEqual(['2026-12-28', '2027-01-13', '2027-01-18'])
    expect(subjects()).toEqual([
      'Car maintenance: 1 due soon',
      'Car maintenance: 1 newly overdue',
      'Car maintenance: 1 overdue',
    ])
  })

  it('alerts again when an item was renewed and then expired', async () => {
    await expire('registration', '2026-12-28')
    await runReminders(env, at('2026-12-29'))
    await expire('registration', '2027-12-28')
    await runReminders(env, at('2026-12-30'))
    expect(await sentRows()).toEqual([])
    await runReminders(env, at('2027-12-29'))
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('alerts for an open Minder code, using the live schedule', async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO minder_logs (id, vehicle_id, code, logged_at) VALUES (1, 1, 'A', '2026-12-28T20:00:00Z')"),
      env.DB.prepare("INSERT INTO due_items (minder_log_id, service_id) SELECT 1, id FROM services WHERE name = 'Oil and filter change'"),
    ])
    await runReminders(env, at('2026-12-29'))
    expect(JSON.parse(send.mock.calls[0][1].body as string).text).toBe(
      'Newly overdue\n- 2024 Honda Odyssey: Oil and filter change, Minder A\n',
    )
  })

  it('tries again the next day after a failed send, without exposing the recipient', async () => {
    await expire('registration', '2026-12-28')
    respond = () => Response.json({ name: 'validation_error', message: `Cannot send to ${TO}` }, { status: 403 })
    await expect(runReminders(env, at('2026-12-29'))).rejects.toThrow(
      /^Resend refused the reminder: 403 validation_error$/,
    )
    expect(await sentRows()).toEqual([])

    respond = () => Response.json({ id: 'email-1' })
    await runReminders(env, at('2026-12-30'))
    expect(await sentRows()).toHaveLength(1)
  })

  it('fails without a recipient instead of sending', async () => {
    await expire('registration', '2026-12-28')
    await expect(runReminders({ ...env, REMINDER_TO: '' }, at('2026-12-29'))).rejects.toThrow('REMINDER_TO is not set')
    expect(send).not.toHaveBeenCalled()
  })

  it('does nothing outside the 8:00 am hour or when nothing needs attention', async () => {
    await runReminders(env, at('2026-12-28'))
    await expire('registration', '2026-12-01')
    await runReminders(env, new Date('2026-12-28T12:00:00Z'))
    expect(send).not.toHaveBeenCalled()
  })
})
