# Findings

> **Generated file.** The findings ledger: review findings raised by `/audit`
> against the work in progress, each with a durable ID, severity (P0-P3), and
> status. `/implement` marks repaired findings `fixed`, a later `/audit` pass
> moves them to `closed`, and `/complete` refuses to land while any P0 or P1
> finding is `open` or `fixed`, then archives resolved findings with the work
> and resets this file.

### F-01 [P3] open - Plan docs describe a tire-rotation exception that does not exist

**File:** blueprint/context/project-overview.md:39
**Found:** 2026-11-08 by /audit independent (scope: current; lens: quality)
**Why it matters:** `project-overview.md:39-40` and `project-plan.md:46` say the
Odyssey starts with the Corolla's intervals "except tire rotation every 5,000
miles". The Corolla seed (`migrations/0001_seed.sql`) already has tire rotation
at 5,000 mi / 6 months, and `migrations/0004_odyssey_intervals.sql` copies every
row unchanged, which is what the spec intends ("tire rotation is already 5,000 mi
/ 6 months"). A later feature reading the overview could assume the two vehicles
differ and add a bogus correction migration.
**Suggested fix:** Reword both passages to say the Odyssey copies the Corolla's
services and intervals as-is (tire rotation 5,000 mi / 6 months on both). No
current requirement is lost.
**Resolution:**

### F-02 [P3] open - Merged attention counts are computed inline without a unit test

**File:** worker/index.ts:135
**Found:** 2026-11-08 by /audit independent (scope: current; lens: tests)
**Why it matters:** The Minder vehicle attention rule (soon/overdue counts after
`mergeMinderStatus` plus leftover `dueItems.length`) lives inline in
`statusByVehicle`, which needs D1, so no test pins it. `coding-standards.md` asks
to keep status math in pure functions so it can be tested without D1. The merge
itself is tested; only the count derivation is not. Evidence for it today is the
spec's manual `curl` done-when.
**Suggested fix:** Move the count into a small pure helper (for example
`attentionFor(merged)` in `worker/minder.ts`) with one test covering merged
overdue, soon, and leftover items. Optional; no behavior change.
**Resolution:** Re-examined 2026-12-22 at 161e73d: still open. The count now lives in
`statusByVehicle` at `worker/status.ts:214`. The new D1 test only checks that
attention does not change after a battery record; no test pins the count itself.

### F-03 [P3] open - Receipt delete reports failure after the row is already gone when R2 delete fails

**File:** worker/routes/receipts.ts:131
**Found:** 2026-11-10 by /audit independent (scope: current; lens: quality)
**Why it matters:** The delete route removes the D1 row first (correct order),
then awaits `RECEIPTS.delete` without a catch. If R2 throws, `app.onError`
returns 500 even though the receipt is deleted. `ConfirmDelete` shows "Couldn't
delete. Try again.", and the retry gets 404, which shows the same error, so the
row stays on screen until a reload. The spec itself calls the leftover object
harmless, so the object delete should not decide the response.
**Suggested fix:** Make the object delete best-effort, as upload cleanup already
does: `await c.env.RECEIPTS.delete(deleted.r2Key).catch((err: unknown) => console.error(err))`,
then return 204.
**Resolution:** Re-examined 2026-12-22 at 161e73d: still open. The uncaught delete is
now at `worker/routes/receipts.ts:319`. This delta does not touch it.

### F-04 [P3] open - "Receipt uploaded." status rides on the history entry and is already populated at mount

**File:** src/ReceiptsPage.tsx:46
**Found:** 2026-11-10 by /audit independent (scope: current; lens: quality)
**Why it matters:** `navigate('/receipts', { uploaded: true })` stores the flag
in `history.state`, and `ReceiptsContent` reads it on every mount. Reloading
`/receipts`, or going Home and pressing Back, shows "Receipt uploaded." again for
an old upload. The `role="status"` paragraph also first renders after
`PageShell` loads, with the text already inside it; screen readers (notably
VoiceOver) often skip text that is present when a live region is inserted, so the
polite announcement the spec asks for may not be spoken. That part is unverified
without assistive-technology evidence.
**Suggested fix:** After reading the flag, clear it with
`history.replaceState(null, '')`. Render the status region empty and set the
message in an effect after mount, so the region already exists when the text arrives.
**Resolution:**

### F-05 [P3] open - Upload rollback path and cache header have no test

**File:** worker/routes/receipts.ts:87
**Found:** 2026-11-10 by /audit independent (scope: tests)
**Why it matters:** The spec's data-integrity rule for upload is "if the insert
throws, best-effort `RECEIPTS.delete(key)` and rethrow (generic 500)". That
catch branch is never exercised, so a regression that leaves orphaned objects or
swallows the error would pass. `receipts.d1.test.ts` also does not assert the
specified `Cache-Control: private, max-age=3600` header, or the served
`Content-Type` for a JPEG.
**Suggested fix:** In `receipts.d1.test.ts`, force the insert to fail (for
example drop or rename the `receipts` table, or wrap `env.DB` so `prepare`
throws for `INSERT INTO receipts`), POST a valid JPEG, and assert 500 plus an
empty `RECEIPTS.list()`. Add the `Cache-Control` assertion to the existing file test.
**Resolution:** Re-examined 2026-12-22 at 161e73d: still open. The rollback branch is
now at `worker/routes/receipts.ts:127`, and no route test asserts `Cache-Control`
or forces the insert to fail.

### F-06 [P3] open - Coding standards still list R2 as planned and omit the D1 test harness

**File:** blueprint/context/coding-standards.md:5
**Found:** 2026-11-10 by /audit independent (scope: current; lens: quality)
**Why it matters:** The header says R2 is "planned but not added" and to "add
their conventions when the first feature that uses them lands"; this feature is
that feature. The Testing stack binding still says routes are tested "with a stub
`env`" and does not mention `worker/test/platform.ts`, the `*.d1.test.ts` naming,
or the `tsconfig.d1test.json` split that keeps wrangler/Node types out of the
Worker program. A later feature could add D1 tests that the Worker tsconfig
compiles, or skip the shared harness.
**Suggested fix:** Move R2 to installed. Add one or two lines: untrusted uploads
are sniffed and served with `nosniff` + `sandbox` CSP; R2/D1 write order is
object then row on create, row then object on delete; D1/R2 route tests use
`startPlatform()` in `*.d1.test.ts` files, covered by `tsconfig.d1test.json`.
**Resolution:**

### F-08 [P3] closed - Overview promises Edit on history rows; spec puts Edit out of scope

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

### F-12 [P3] open - Root tsconfig adds a deprecated `baseUrl` that errors under TypeScript 6

**File:** tsconfig.json:10
**Found:** 2026-11-13 by /audit independent (scope: current; lens: quality)
**Why it matters:** This delta adds `compilerOptions.baseUrl: "."` (plus `paths`) to the solution-style root `tsconfig.json` so the shadcn CLI can find the `@/` alias. TypeScript 6 deprecates `baseUrl`: `npx tsc -p tsconfig.json --noEmit` fails with TS5101 ("Option 'baseUrl' is deprecated..."). `npm run build` (`tsc -b`) does not surface it, but editors load the root config for files outside the referenced projects and report the error, and a later `shadcn add` or TS 7 upgrade inherits a broken option.
**Suggested fix:** Delete the `"baseUrl": "."` line and keep `"paths": { "@/*": ["./src/*"] }` (paths resolve relative to the config file without `baseUrl` since TS 4.1). No current requirement is lost; `tsconfig.app.json` already carries the alias the build uses.
**Resolution:**

### F-13 [P3] open - Past-line migration links accessory lines that a user cannot unlink

**File:** migrations/0011_link_other_maintenance.sql:21
**Found:** 2026-12-22 by /audit independent (scope: current; lens: quality)
**Why it matters:** The SQL follows the spec's rules exactly, but those rules
accept lines that are not the service. Run against scratch data, `Key fob
battery` and `Battery cable` link to Battery, `Wiper fluid` to Wiper blades,
`Headlight alignment` to Wheel alignment, `Brake pads measured 6mm` to Brake pads
and rotors, and `New tire warranty` to New tires. If a live record holds such a
line and it is the newest match, the vehicle page shows a wrong last done. The app
has no way to edit a record, so undoing it means deleting and re-entering the
record or running SQL. Whether the live data holds such lines is not known.
Only `service_id` changes, so no text or amounts are lost.
**Suggested fix:** Before the remote migration, the owner runs the migration's
matching query as a read-only `SELECT` (item id, description, proposed service)
and reviews the list. If a wrong line appears, add its word to the spec's
exclusion list and to `0011` before it is applied. No current requirement is lost.
**Resolution:** Re-examined 2026-12-22 at 161e73d: still open at P3, with the live risk
narrowed. The owner reports a read-only live preview of the rules as they stood
at c8eb76d: 8 proposed links, all judged correct. Adding `batteries` can only affect
lines containing that word. On scratch data the current SQL links the one
reported live line with it (`INTERSTATE BATTERIES GROUP 35 ...`) to Battery and
leaves `BATTERY CORE` unmatched. The rules still accept accessory lines, so a
line added after that preview and before the migration is unreviewed. Rerun the
preview just before applying `0011`; expect 9 links. The live results are
owner-reported and were not checked by this review.
Re-examined 2026-12-23 at ce03829: still open, with a smaller impact. The app can now
edit a record, so a wrongly linked line can be set to Other (not tracked) from service
history without SQL or re-entry. The migration rules are unchanged.

### F-14 [P2] closed - Reopening Edit before the list refreshes can silently undo the last edit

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

### F-15 [P3] closed - Focus is lost after an edit that moves the row to another year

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

### F-16 [P3] closed - Three edit guarantees can break without a failing test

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

### F-17 [P2] closed - Dismissing the edit drawer during a save can lose the next edit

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

### F-18 [P3] open - Odometer, Minder, and last done drawers can still be dismissed during a save

**File:** src/VehicleDrawers.tsx:193
**Found:** 2026-12-23 by /audit independent (scope: current; lens: quality)
**Why it matters:** Only the edit and add-service drawers pass `busy`. The other three share
one open state with add-service, so a late save closes whichever of them is open by then.
Reproduced in the built app at 1280px and 390px with `POST` delayed 6 seconds: save an
odometer reading, press Escape, open Add service, and type a shop. When the reading
finishes, the service drawer closes and the typing is gone. A dismissed save that fails
shows no error. The Minder and last done drawers use the same path (read, not run). This
predates the feature, needs a slow connection, and does not change saved data.
**Suggested fix:** Give `OdometerForm`, `MinderForm`, and `BaselineForm` the same
`onSavingChange` prop, and pass `busy` to all four drawers in `VehicleDrawers`.
**Resolution:**

### F-19 [P3] open - Typing in the service form during a save is dropped

**File:** src/ServiceForm.tsx:159
**Found:** 2026-12-23 by /audit independent (scope: current; lens: quality)
**Why it matters:** The buttons are disabled while a save runs, but the fields still accept
input. The request already holds the earlier values. Reproduced in the built app at both
widths with `PUT` delayed 5 seconds: save the shop as `Second`, then change it to another
name before the save finishes. The drawer closes with `Second` saved and no message. It
needs a slow connection, and the row shows the saved value afterward. The form behaved
this way before the feature.
**Suggested fix:** Block input while `saving`, for example by wrapping the fields in
`<fieldset disabled={saving}>`, and check that focus returns to a sensible field after an error.
**Resolution:**

### F-20 [P3] open - A failed background refresh discards an open edit form

**File:** src/api.ts:92
**Found:** 2026-12-23 by /audit independent (scope: current; lens: quality)
**Why it matters:** `refresh` keeps the current data on screen while it loads, but a failed
refresh switches the page to its error state. That unmounts the page content, including an
open drawer. Reproduced in the built app at both widths: delete one record, open Edit on
another while the list reloads, and type. When that reload fails, the drawer and the typing
are replaced by "Couldn't load service history." It needs a failed request inside that short
window, and no saved data changes. The hook behaved this way before; the edit form is one
more place where typing can be lost.
**Suggested fix:** When a refresh fails and data is already on screen, keep that data and show
a small "Couldn't refresh" message with a retry instead of the full error panel.
**Resolution:**
