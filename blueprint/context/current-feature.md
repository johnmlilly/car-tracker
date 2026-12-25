# Feature: Email reminders

**From build-plan:** feature 14
**Build attempt:** 1
**Status:** verified
**Branch:** claude/elegant-goldberg-sbojsc (session branch, in place of feature/email-reminders)

## Goal

Email the owner when something needs attention, so nobody has to remember to open the app.

## In scope

- One daily run at 8:00 am Eastern that sends at most one email.
- **Monday:** a digest of everything soon or overdue, for service items, registration, and
  inspection. It is sent only when something is overdue or newly due soon, so an item that is
  only due soon triggers one email and an overdue one repeats weekly (owner decision
  2026-12-25).
- **Other days:** an alert listing only the items that are newly overdue.
- State that stops an item from being reported as new twice.

## Out of scope

Settings in the app, an unsubscribe link, HTML email, a link to the app (nothing may depend on
the hostname), an odometer reminder (dropped by the owner 2026-12-25), push notifications, and
retries within the same day.

## Build loop

`stepReview: feature` and `checkpointCommits: disabled`: build every step, then review once.
The change adds a migration and sends email, so an independent review is required.

## Build steps

1. [x] **What to send.** Pure `planReminder` picks the digest, the alert, or nothing, and writes
   the subject and text. *Done when:* unit tests cover Monday and other days, already sent
   items, and 8:00 am in both daylight and standard time.
2. [x] **Send and remember.** Add the `sent_reminders` table, the Resend call, and
   `runReminders`. *Done when:* D1 tests show an item is sent as due soon once and alerted once,
   alerted again after it was cleared and went overdue again, and tried again the next day after
   a failed send.
3. [x] **Schedule it.** Add the Worker entry with `scheduled`, the cron trigger, config, and
   setup docs. *Done when:* tests, lint, and build pass, and the built Worker sends one correct
   request for each kind of email in the local Workers runtime.

## Files / areas

- `worker/reminders.ts`: planning, running, and sending. `worker/main.ts`: Worker entry with
  `fetch` and `scheduled`; `worker/index.ts` stays the Hono app.
- `worker/db/schema.ts`, `migrations/0014_sent_reminders.sql`
- `shared/format.ts`: `RENEWAL_LABELS` and `formatExpiration` move here from `src/format.ts`.
- `wrangler.jsonc`, `worker-configuration.d.ts`, `AGENTS.md`, `coding-standards.md`,
  `project-overview.md`

## Data / contracts

- `sent_reminders`: `item_key` (text, primary key), `status` (`soon` or `overdue`), and
  `sent_on` (Eastern date). A row means the owner was told that the item has that status. A row
  is removed when its item's status changes, so the same status counts as new next time. This
  replaces the overview's `reminder_sends` table, whose digest rows nothing would read.
- `item_key`: `<vehicleId>:service:<serviceName>` or `<vehicleId>:renewal:<kind>`.
- An email records every item it lists, so Tuesday does not repeat Monday's overdue items.
- Rows are written only after Resend accepts the email. A failed send throws, so the run shows
  as failed in Cloudflare and an overdue alert is tried again the next morning.
- Status comes from `statusByVehicle`, the same source as the app.
- Cron `0 12,13 * * *` (UTC). The run continues only when the scheduled time is 8:00 am in
  `America/New_York`.
- Resend: `POST https://api.resend.com/emails` with `from`, `to`, `subject`, `text`, and
  `Idempotency-Key: car-tracker-<date>`, so a repeated run on one day cannot send twice.
- `REMINDER_FROM` is a var. `RESEND_API_KEY` and `REMINDER_TO` are secrets: the recipient is a
  personal address and stays out of the repository. Neither is logged.

## Testing

Unit tests for `planReminder` and the time check; D1 tests for `runReminders` with a stubbed
`fetch`. No test sends real email.

## Notes for the AI

- Mileage items use the estimated odometer, as the app does.
- Resend's own error text may name the recipient, so log only its status and error name.
