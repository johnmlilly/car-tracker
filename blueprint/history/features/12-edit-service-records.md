# Feature: Edit service records

**From build-plan:** feature 12
**Build attempt:** 1
**Branch:** feature/edit-service-records
**Status:** verified

## Goal

Fix a mistake in a saved service record from the service history page, without
deleting and re-entering it.

## In scope

- An Edit button on each expanded service history row, for manual and receipt records.
- Changing the date, odometer, shop, total, and line items (add, change, remove).
- Keeping last done, the record's odometer reading, and Minder items in step.

## Out of scope

- Moving a record to another vehicle.
- Changing the linked receipt, what was read from it, or its Minder code.
- Edit history or undo.
- Editing baselines or manual odometer readings.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then stop for one review.
`workflow.checkpointCommits` is `disabled`: no commits between steps; `/complete`
creates the feature commit. Run `npm test`, `npm run lint`, and `npm run build`
before the review.

## Build steps

- [x] **1. Decide Minder changes.** Add a pure function that works out which Minder
  items an edited record closes, hands to another record, or reopens.
  Done when: unit tests cover every row of the Minder table below.
- [x] **2. Save an edit.** Add `PUT /api/service-records/:id`.
  Done when: D1 tests cover the changed fields, last done, the odometer reading, the
  Minder items, a receipt record, a 30-line record, and rejected edits that change
  nothing.
- [x] **3. Edit from service history.** Add the Edit button and drawer.
  Done when: in the built app, a manual and a receipt record can each be edited, the
  row shows the new values, errors appear by their field, and Cancel changes nothing.

## Files / areas

- `worker/serviceRecord.ts` and its test - Minder decisions
- `worker/serviceRecordWrite.ts` - checks and closure handling shared by create, edit,
  and delete
- `worker/routes/serviceRecords.ts` and its D1 test - the route
- `worker/routes/odometer.ts` - message for readings owned by a record
- `src/ServiceForm.tsx` - submit with `PUT`
- `src/HistoryRow.tsx`, `src/ServicesPage.tsx` - Edit button and drawer
- `src/ServiceForm.tsx`, `src/ReceiptReviewPage.tsx`, `src/format.ts` and its test -
  shared money prefill

No schema change or migration.

## Data / contracts

**`PUT /api/service-records/:id`** takes a full `ServiceRecordInput`, the same body and
rules as creating a record.

| Result | Response |
|---|---|
| Saved | 200 with `ServiceRecordsResponse` for the record's vehicle |
| Invalid field | 400 with messages by field; nothing changes |
| Unknown or invalid id | 404 |

- The vehicle, `source`, receipt link, receipt status, and `minderCode` never change.
- Line items are replaced as a set, in the order sent.
- The odometer check ignores the record's own reading and still checks every other
  reading, including manual ones.
- Clearing the odometer removes the record's reading; adding one creates it.
- All writes run in one batch, so an edit saves completely or not at all.

**Minder items.** A record covers an item when they share a service and the record's
date is on or after the code's date (Eastern), as it does today.

| Item before the edit | Edited record | Result |
|---|---|---|
| Closed by this record | still covers it | stays closed by this record |
| Closed by this record | no longer covers it, another record does | closed by that record |
| Closed by this record | no longer covers it, none does | open again |
| Open | covers it only because of the edit | closed by this record |
| Open | already covered it before the edit | stays open |
| Closed by another record | any | unchanged |

The fifth row is a code logged later the same day as the service. Fixing a typo in the
shop name must not close it.

## Testing

- Unit (`npm test`): the Minder table and the money prefill.
- D1 tests: as listed in step 2.
- No Browser tests command exists, so add no browser suite. Check the built app at
  390px and 1280px.

## Notes for the AI

- D1 allows 100 bound parameters per statement. Thirty lines at four parameters each
  is 120, so do not bind the record id once per line.
- In SQL, `service_record_id <> ?` skips rows where it is null, which would drop every
  manual reading from the odometer check.
- Keep the drawer outside the filtered list, so it still closes cleanly when an edited
  record stops matching the filter.
- Reuse `ServiceForm` and `ResponsiveDrawer`. Return focus to Edit on close.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":4495,"specSha256":"bb0fa7946e1ccf51bc14cfda9edde99731523e607e33e75d281bbc570963d2f7","branch":"refs/heads/feature/edit-service-records","head":"5b8b667554c13ecc28e4b157caf6f5980e33838c","baseRef":"refs/heads/main","baseCommit":"1d63634f2c8ffd53b6130fa795456b137eea7ba1","sourceTree":"65ec1f67ecb2e4ad67a3d90d3b5d48f636dc2dd5","landing":"local-merge","absentOptional":[]} -->

## Findings

### 12/F-08 [P3] closed - Overview promises Edit on history rows; spec puts Edit out of scope

**File:** blueprint/context/project-overview.md:243
**Found:** 2026-11-13 by /audit independent (scope: current; lens: quality)
**Why it matters:** The service history passage rewritten in this delta says a
row "expands to its line items with amounts, Edit, and Delete". The spec's Out of
scope section says there is no update endpoint, ships Delete only, and asks for
Edit to be recorded as a follow-up. No follow-up exists in `build-plan.md`, so a
later feature reading the overview could assume Edit shipped or treat it as
already planned.
**Suggested fix:** Either add an "Edit a service record" follow-up line to
`blueprint/build-plan.md` and mark the overview passage as planned, or drop "Edit"
from the overview sentence. No current requirement is lost.
**Resolution:** Closed 2026-12-23 at ce03829 by /audit independent. The mismatch is gone:
the overview (now `project-overview.md:300`) attributes Edit to feature 12, and this
delta ships it. Edit was exercised in the built app on a manual and a receipt record.

### 12/F-14 [P2] closed - Reopening Edit before the list refreshes can silently undo the last edit

**File:** src/ServicesPage.tsx:302
**Found:** 2026-12-23 by /audit independent (scope: current; lens: quality)
**Why it matters:** After a save, the drawer closes and the page starts a separate
GET. Until it finishes, the row and its Edit button still hold the old record, and
`formValues(record)` prefills from it. `PUT` replaces the whole record, so saving
again writes the old values back. Reproduced in the built app at 1280px and 390px
with the refresh delayed 4 seconds: save shop as `Second`, choose Edit again, change
only the total, save. The shop reverts to its earlier value with no message. It needs
a slow connection and a quick second edit, and the old value is visible in the form.
**Suggested fix:** The `PUT` response already holds the refreshed
`ServiceRecordsResponse`, but `ServiceForm` discards it. Pass it to `onSaved` and show
it at once, or disable Edit until the refresh finishes. No current requirement is lost.
**Resolution:** Repaired 2026-12-23: the page shows the `PUT` response at once (`replace` in
`useApi`) and drops any load in progress. With GETs delayed 4 seconds, a second edit
prefills the saved values and keeps them, at 1280px and 390px.
Closed 2026-12-23 at 3c3708f by /audit independent. Rerun in the built app with GETs
delayed 4 seconds: the second edit prefilled the saved shop and kept it at both widths. A
save made while the refresh after a delete was still loading showed the saved values and
did not bring the deleted row back. F-17 is a separate path, dismissing the drawer
before the save finishes; this repair did not cause it.

### 12/F-15 [P3] closed - Focus is lost after an edit that moves the row to another year

**File:** src/ServicesPage.tsx:287
**Found:** 2026-12-23 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec says to return focus to Edit on close. The drawer keeps
the button element it was opened from. Changing the year moves the row to another
year section, which remounts it, so that element is gone and focus falls to `body`.
Reproduced in the built app at both widths by changing 2025 to 2026 and back. Keyboard
and screen reader users restart at the top of the page. An edit within the same year,
and Cancel, return focus correctly. By the same mechanism, a row that stops matching
the filter should lose focus too (not run).
**Suggested fix:** When the saved button is no longer connected, focus the record's
current Edit button if it is shown, otherwise the page heading.
**Resolution:** Repaired 2026-12-23: the drawer looks up the record's Edit button on close and
falls back to the page heading. Checked in the built app for a move to another year, a row
dropped by the filter, and Cancel, at 1280px and 390px.
Closed 2026-12-23 at 3c3708f by /audit independent. Rerun in the built app at both widths:
focus lands on the record's Edit button after a move to another year and after Cancel, and
on the page heading when the filter drops the row.

### 12/F-16 [P3] closed - Three edit guarantees can break without a failing test

**File:** worker/routes/serviceRecordEdit.d1.test.ts:252
**Found:** 2026-12-23 by /audit independent (scope: current; lens: tests)
**Why it matters:** The code is correct today: a scratch D1 test passed for all
three. But each of these changes, made in a scratch copy, left the edit, service
record, and Minder unit tests green:
- Passing `closed` instead of `released` to `clearDetails` (`serviceRecordWrite.ts`).
  A still-covered item would move to another record that also covers it, against the
  first row of the spec's Minder table.
- Dropping the vehicle filter from `loadClosures` or `openDueItems`. A Corolla record
  could take over or close an Odyssey Minder item.
- Running the statements one at a time instead of in one batch. A failure partway
  would lose the record's lines and reading.
**Suggested fix:** Add three D1 cases: edit only the shop on a closing record while a
second record also covers the item; edit with a Corolla record holding the same
service; and force a late statement to fail (for example a trigger that aborts inserts
into `odometer_logs`), then assert a 500 and an unchanged `snapshot()`.
**Resolution:** Repaired 2026-12-23: three D1 tests added. Each of the four breaks listed above
now fails one of them in a scratch copy.
Closed 2026-12-23 at 3c3708f by /audit independent. In a new scratch copy, passing `closed`
for `released`, dropping the vehicle filter from `openDueItems`, dropping it from
`loadClosures`, and running the statements one at a time each failed a test.

### 12/F-17 [P2] closed - Dismissing the edit drawer during a save can lose the next edit

**File:** src/ServicesPage.tsx:303
**Found:** 2026-12-23 by /audit independent (scope: current; lens: quality)
**Why it matters:** Cancel is disabled while a save is running, but Escape (and, by the same
`onOpenChange`, the close button, a tap outside, and a phone swipe) still closes the
drawer. The `PUT` keeps running, and its result acts on whatever is open later.
Reproduced in the built app at 1280px and 390px with `PUT` delayed 3 seconds:
- Save record A, press Escape, open record B, and type. When A's save finishes, B's drawer
  closes and the typing is gone.
- Save a new shop on A, press Escape, and open A again. The form holds the old shop, so
  changing only the total and saving puts the old shop back with no message.
- If the dismissed save fails, no error is shown anywhere, against the coding standard
  "never fail silently".
It needs a slow connection and a dismissed drawer.
**Suggested fix:** Ignore close requests from the edit drawer while its save is running, the
way Cancel already is. For example, have `ServiceForm` report its saving state and skip
`onOpenChange(false)` until it ends. The add-service drawer closes the same way and can
share the fix. No current requirement is lost.
**Resolution:** Repaired 2026-12-23: the edit and add-service drawers ignore close requests
while a save runs. With saves delayed 3.5 seconds, Escape, the close button, a tap outside,
and a phone swipe left both drawers open at 1280px and 390px. A failed edit showed its error
and kept the typed values. With no save running, the edit drawer still closes by Escape, a
tap outside at 1280px, and a swipe at 390px.
Closed 2026-12-23 at 5b8b667 by /audit independent. Rerun in the built app with saves
delayed: Escape, the close button, a tap outside, and a phone swipe left the edit drawer
open at 1280px and 390px, and it closed with the saved values once the save finished. A
failed save showed its error, kept the typed values, and could then be dismissed. The
add-service drawer stayed open for Escape and a tap outside at both widths. No new defect
from the repair was found. F-18 to F-20 are separate paths that this repair did not cause.

## Independent review

**Status:** passed
**Target commit:** 5b8b667554c13ecc28e4b157caf6f5980e33838c
**Base commit:** 1d63634f2c8ffd53b6130fa795456b137eea7ba1
**Base ref:** main
**Spec hash:** bb0fa7946e1ccf51bc14cfda9edde99731523e607e33e75d281bbc570963d2f7
**Prepared by:** claude
**Builder model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested reviewer:** claude
**Requested model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested execution:** automatic
**Requested at:** 2026-12-23T20:09:07Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** not recorded (session policy keeps model identifiers out of the repository)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-23T20:17:11Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `1d63634..5b8b667` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `npm run lint`: pass
- `npm run build`: pass (includes the typecheck)
- `npm test`: pass (27 files, 473 tests)
- `npm run db:migrate:local`, `npm run build`, and `vite preview` in a scratch copy: pass
- Focused edit, service record, and Minder unit tests against 12 deliberate breaks in a scratch copy: 11 breaks failed a test, 1 did not (see Evidence)

### Evidence

- Request checked first: `HEAD`, the merge base with `main`, and the spec hash match, and only `review.md` differed from the target.
- Read the complete delta, plus the schema, status, odometer, and receipt confirm code it relies on. Create, delete, and receipt confirm keep their statements and order after the refactor.
- Edit batch order is safe for foreign keys: release Minder items, hand over, delete the reading and lines, update the record, insert lines and reading, close items. Thirty lines bind 90 parameters.
- Built app at 1280px and 390px: manual and receipt edits, Cancel, field error, failed save, slow save with dismissal attempts, a second edit during a slow refresh, a move to another year, and a row dropped by the filter. All behaved as the spec says.
- Breaks caught by tests: wrong handover list, missing vehicle filters (2), manual readings skipped, own reading counted, bound record id, statements run one at a time, same-day code closed, own lines kept as candidates, odometer column not saved, and no handover on delete.
- Break not caught: removing the `closed_by_service_item_id IS NULL` guard when closing items. It only matters when two saves overlap, and it predates this feature, so it is not a finding.
- F-17 repair confirmed by rerunning its scenarios.

### Findings

- F-17 closed
- F-18 (P3) open, new
- F-19 (P3) open, new
- F-20 (P3) open, new
- Earlier P3 findings F-01 to F-06, F-12, and F-13 remain open and were not re-examined in this pass

### Remaining risk

- No Browser tests command exists, so the drawer, focus, and slow-save behavior is covered only by manual browser runs in Chromium, not iPhone Safari.
- A save has no client timeout. If a request hangs, the drawer stays open until the browser gives up or the page is reloaded.
- Edits are last write wins across tabs or devices, which is reasonable for one user.
- Remote D1 was not contacted. The parameter limit was exercised on local D1 only.

## Try it now

Run or do:

Run `npm run db:migrate:local`, then `npm run dev`. Open the Corolla at
http://localhost:5173, choose Add, then Service, and save an oil change dated today. Open
service history, expand the record, choose Edit, change the date to last month, and save.

Expected:

The row shows the new date without a reload. On the Corolla's schedule, the last done date
for Oil and filter change is the new date too.

This proves:

An edit saves in place, and last done follows it.
