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


<!-- blueprint:completion {"schemaVersion":2,"specBytes":4055,"specSha256":"e88b96769cc82c0c65d840274977b48fd5fa5d274f0dec963dbfe4ac5a2b06f3","branch":"refs/heads/claude/elegant-goldberg-sbojsc","head":"ed2fd85e32d2bf8bcc8934372113200c96dec193","baseRef":"refs/heads/main","baseCommit":"88caf153298087fd5574583292a76954b1fef4e3","sourceTree":"74887556d25a4b4989c164c39ac80722620a90f8","landing":"local-merge","absentOptional":[]} -->

## Independent review

**Status:** passed
**Target commit:** 027dda8dcee66480c8994e3b507dc7acc0912319
**Base commit:** 88caf153298087fd5574583292a76954b1fef4e3
**Base ref:** main
**Spec hash:** e88b96769cc82c0c65d840274977b48fd5fa5d274f0dec963dbfe4ac5a2b06f3
**Prepared by:** claude
**Builder model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested reviewer:** claude
**Requested model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested execution:** automatic
**Requested at:** 2026-12-25T20:33:15Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** not recorded (session policy keeps model identifiers out of the repository)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-25T20:40:00Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `88caf15..027dda8` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

All commands ran in a scratch copy of the target commit.

- `npx vitest run --shard=1/2` and `--shard=2/2`: pass (32 files, 564 tests)
- `npm run lint`: pass
- `npx vite build`: pass
- `npx tsc -p <config>` for the app, node, worker, and d1test configs: pass
- `npx wrangler types --check`: pass (generated types are current)
- `npx drizzle-kit generate`: pass (no schema drift from migration 0014)
- Built Worker in the local Workers runtime with Resend replaced by a local stub: pass

### Evidence

- The built Worker sent nothing at 12:00 UTC in standard time, failed the run when the stub
  returned 500, sent the Monday digest on a repeated run with the same idempotency key, stayed
  quiet on Tuesday, and repeated overdue items the next Monday. `/api/vehicles` still returned 200.
- A near worst case (one Minder code with every service, every interval overdue, all four
  renewals) saved 23 rows. That is 69 bound values, under D1's limit of 100.
- 10 of 11 deliberate breaks in `worker/reminders.ts` failed the reminder tests. The survivor
  removes `onConflictDoNothing`, which only matters when two runs overlap.
- Recipient and API key come from secrets. Neither is in the delta, and the thrown error holds
  only Resend's status and error name.
- No skipped, focused, or placeholder tests. The overview's source hash matches the plans.

### Findings

- None from this delta. F-06 (P3) was re-examined and stays open; other open findings are P3.

### Remaining risk

- Real delivery was not verified: Resend is unreachable from this environment, so the live
  request format, idempotency behavior, domain verification, and secrets are untested.
- The live cron trigger and the remote migration were not verified.
- A failed Monday run is not retried that day. Overdue items go out the next morning, but items
  that are only due soon wait until the next Monday. The spec accepts this.
- If the email is accepted but the database write then fails, the next run can repeat it once.
- An item whose status moves back and forth, for example after a corrected odometer reading,
  counts as new again and can send a second due soon email. The spec accepts this.

## Try it now

Reminders run only on a schedule, so check them after deploying:

1. In the Cloudflare dashboard, open the Worker's Cron Events after the next 8:00 am Eastern and
   confirm that both runs succeeded. One of the two UTC runs does nothing by design.
2. If something is overdue or, on a Monday, newly due soon, one email arrives from
   `reminders@johnlilly.dev`. Compare it with the same items on the vehicle page.
3. On a day when nothing is due, no email is the correct result.
