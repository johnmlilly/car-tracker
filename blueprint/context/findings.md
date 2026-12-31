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
Fixed in feature 13: the count is now the pure `countAttention` in `shared/schedule.ts`,
tested in `shared/renewals.test.ts`.
Re-examined 2026-12-23 at e6fffd8: reopened, partly repaired. The helper only counts a list
of statuses. The part this finding is about, which lists go in, is still inline at
`worker/status.ts:242`. Removing `...merged.dueItems` there, which drops leftover Minder
items from the overdue count, still passes all 526 tests. Renewals in the count are pinned
by the D1 test. The code itself is correct. To close: one D1 test that logs a Minder code
with a service that has no schedule item and checks `attention.overdue`.
Re-examined 2026-12-23 at ae960b7: still open. Removing `...merged.dueItems` still passes the
`worker` and `shared` tests.

### F-03 [P3] closed - Receipt delete reports failure after the row is already gone when R2 delete fails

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
Repaired 2026-12-31 in feature 21: the file delete is caught and logged, and the route returns 204.
Covered by a D1 route test with a failing R2 delete.
Closed 2026-12-31 at edff4e9 by /audit independent: the catch is at
`worker/routes/receipts.ts:347`, after the row delete, so a file error is logged and the
response stays 204. Removing the catch makes the new route test fail. No new defect found
in the repair.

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
**Resolution:** Re-examined 2026-12-31 at edff4e9: still open, with a smaller reach. The success
message is gone because a successful read now opens review. The "couldn't be read" message at
`src/ReceiptsPage.tsx:166` still reads the history entry at mount.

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
Re-examined 2026-12-23 at e6fffd8: still open for the receipt rollback, now at
`worker/routes/receipts.ts:120`. The file headers moved to the shared `fileHeaders`, and the
renewals D1 test now checks `Cache-Control` and the JPEG `Content-Type` through it.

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
**Resolution:** Re-examined 2026-12-25 at 027dda8: still open. This delta removed Resend and Cron
Triggers from the header's planned list and added their conventions, but the header still lists
R2 and receipt extraction as planned, and the D1 test harness is still not described.

### F-12 [P3] open - Root tsconfig adds a deprecated `baseUrl` that errors under TypeScript 6

**File:** tsconfig.json:10
**Found:** 2026-11-13 by /audit independent (scope: current; lens: quality)
**Why it matters:** This delta adds `compilerOptions.baseUrl: "."` (plus `paths`) to the solution-style root `tsconfig.json` so the shadcn CLI can find the `@/` alias. TypeScript 6 deprecates `baseUrl`: `npx tsc -p tsconfig.json --noEmit` fails with TS5101 ("Option 'baseUrl' is deprecated..."). `npm run build` (`tsc -b`) does not surface it, but editors load the root config for files outside the referenced projects and report the error, and a later `shadcn add` or TS 7 upgrade inherits a broken option.
**Suggested fix:** Delete the `"baseUrl": "."` line and keep `"paths": { "@/*": ["./src/*"] }` (paths resolve relative to the config file without `baseUrl` since TS 4.1). No current requirement is lost; `tsconfig.app.json` already carries the alias the build uses.
**Resolution:** Re-examined 2026-12-28 at cdbbfe4: still open. This delta adds a project
reference to the same file, and `npx tsc -p tsconfig.json --noEmit` still fails with TS5101.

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
Re-examined 2026-12-23 at e6fffd8: still open, and the Renew drawer is one more place it
happens. Deleting a saved date refreshes the page while the form stays open. With that
refresh failing, the drawer and the typed date and cost are replaced by "Couldn't load this
vehicle." (reproduced at 1280px and 390px). The delete itself had succeeded.

### F-21 [P3] open - An empty PDF is dropped and the renewal saves without it

**File:** src/RenewalForm.tsx:102
**Found:** 2026-12-23 by /audit independent (scope: current; lens: quality)
**Why it matters:** `classifyFile` accepts a 0 byte PDF, so the drawer shows "Selected:
empty.pdf". The server treats an empty file as no file, as the spec says, and returns 201.
The drawer closes as if everything saved, but the entry has no file and nothing says so.
Reproduced in the built app at 1280px and 390px. It needs a broken or unfinished download,
and an entry cannot get a file later, so the fix is to delete it and enter it again. An
empty image is not affected because it fails to decode.
**Suggested fix:** In `chooseFile`, reject `chosen.size === 0` with a file message such as
"That file is empty. Choose another." Leave the server rule as the spec has it.
**Resolution:**

### F-22 [P3] open - Focus leaves the Renew drawer when a save fails

**File:** src/RenewalForm.tsx:159
**Found:** 2026-12-23 by /audit independent (scope: current; lens: quality)
**Why it matters:** `<fieldset disabled={saving}>` disables the focused Save button, so the
browser moves focus to the page body. After a failed save it stays there. Reproduced in the
built app at 1280px and 390px: press Enter on Save with the request blocked, and
`document.activeElement` is `BODY`. The next Tab goes back into the drawer, but on wide
screens it lands on Close, not on Save or the field with the error. The error text is still
announced by its alert role, and nothing typed is lost.
**Suggested fix:** After a failed save, focus the first field with an error, or Save when
the error is for the whole form, once the fieldset is enabled again.
**Resolution:**

### F-23 [P3] open - Dealer "safety inspection" lines no longer match Multi-point inspection

**File:** migrations/0013_state_inspection.sql:6
**Found:** 2026-12-23 by /audit independent (scope: current; lens: quality)
**Why it matters:** The keyword `safety inspection` is not specific to Virginia. With the
migrated keywords, `27-point safety inspection`, `Courtesy safety inspection`, and `Brake
safety inspection` now suggest State inspection, and `Multi-Point Safety Inspection` suggests
nothing. All four suggested Multi-point inspection before. If a Minder B item is open and the
suggestion is accepted, the multi-point inspection stays overdue after it was done. The
migration also moves past lines with this wording, including `Multi-Point Safety Inspection`,
so it disagrees with the matcher there. The code follows the spec's rule, and the owner can
change the service at review or by editing the record.
**Suggested fix:** Before the remote migration, list the matching live lines with a read-only
`SELECT` and confirm each is a state inspection. If dealer wording like this appears, use
narrower phrases such as `virginia safety inspection` in both places. That narrows the spec's
rule, so it needs the owner's decision.
**Resolution:**

### F-24 [P3] open - Minder items already closed by a state inspection stay closed

**File:** migrations/0013_state_inspection.sql:8
**Found:** 2026-12-23 by /audit independent (scope: current; lens: quality)
**Why it matters:** The migration changes `service_items.service_id` but not
`due_items.closed_by_service_item_id`. Reproduced on a scratch database: a Multi-point
inspection item from code B, closed by `Fee: Virginia State Inspection`, is still closed after
`0013`, now by a State inspection line. The multi-point inspection never shows as due. Editing
only the shop on that record then reopens it as overdue since the old code date, with no
explanation. The wrong closure predates this change. Whether the live data has one is not known.
**Suggested fix:** Before the remote migration, run a read-only `SELECT` for due items whose
closing line has a different service once relabeled. If any exist, decide per item whether to
reopen it, and add that statement to `0013` before it is applied. If none exist, close this.
**Resolution:**

### F-25 [P3] open - No test uses the State inspection keywords the migration stores

**File:** worker/receiptExtraction.test.ts:97
**Found:** 2026-12-23 by /audit independent (scope: current; lens: tests)
**Why it matters:** The matcher tests use a hand-written copy of the service list, and the
migration test checks only relabeled lines. Removing `safety inspection` from the keywords in
`0013` still passes all 532 tests, but new receipts with that wording would match Multi-point
inspection again. The stored keywords are correct today.
**Suggested fix:** In `worker/db/migrations.d1.test.ts`, load `services` from the migrated
database and assert that `matchService` returns State inspection for one line of each wording.
**Resolution:**

### F-26 [P3] open - Clicking a car name after its note is renamed or deleted creates an empty note

**File:** obsidian-plugin/src/main.ts:68
**Found:** 2026-12-28 by /audit independent (scope: current; lens: quality)
**Why it matters:** `noteOpener` checks that the note exists only when the block is drawn. The
click handler it returns calls `openLinkText` without checking again. Reproduced with the built
`main.js` and a stubbed Obsidian API: draw the table, make the note lookup return nothing, then
click the car name, and `openLinkText` is still called with the missing name. The spec says
Obsidian creates a note that doesn't exist, so a dashboard left open while the car's note is
renamed or deleted can add an empty note to the vault. No existing data changes. The real
Obsidian result was not run.
**Suggested fix:** Repeat the `getFirstLinkpathDest` check inside the click handler, and open the
car's app page when it finds nothing.
**Resolution:**

### F-27 [P3] open - A slow connection test can overwrite a newer result in settings

**File:** obsidian-plugin/src/settings.ts:72
**Found:** 2026-12-28 by /audit independent (scope: current; lens: quality)
**Why it matters:** `connect` runs when settings open and on every Test press, and writes its
result with no check that it is still the latest. Changing a setting makes a new client, so the
old request keeps running. With a wrong address that never answers, fix the URL and press Test:
it shows "Connected" and the note fields, then up to 20 seconds later the first request times
out, changes the text to "Can't reach car-tracker.", and removes the note fields. Pressing Test
again recovers, and saved settings are unaffected. Found by reading, not run.
**Suggested fix:** After the `await` in `connect`, return early when the plugin's current client
is no longer the one that made the request.
**Resolution:**

### F-28 [P2] fixed - Confirm can save to the other vehicle after a vehicle change loses its response

**File:** src/ReceiptReviewPage.tsx:158
**Found:** 2026-12-31 by /audit independent (scope: current; lens: quality)
**Why it matters:** Any failed `PUT /vehicle` is treated as not applied: the picker goes back to
the old vehicle and Confirm is enabled. If the server saved the change but the response was
lost, the receipt already belongs to the new vehicle, and confirm uses the stored vehicle
without checking which one the screen showed. Reproduced in the app at 390px and 1280px by
dropping the response: the picker shows the Corolla with "Couldn't change the vehicle. Try
again.", Confirm succeeds, the page opens the Corolla's services, and the record is on the
Odyssey. An odometer reading and closed Minder items would go to the wrong vehicle too. The
same follows from the code when another tab changed the vehicle. It needs a dropped connection at the wrong
moment, and deleting the record and entering it again recovers it.
**Suggested fix:** Send the displayed vehicle id with Confirm and answer 409 when it differs from
the receipt's vehicle (check it in the confirm route at `worker/routes/receipts.ts:272`), with a
D1 test. Choosing the vehicle again already repairs the state, since the same vehicle is accepted.
**Resolution:** Repaired 2026-12-31 in feature 21, step 5: Confirm now sends the vehicle shown, and the server answers 409 when it differs. D1 test added.
Re-examined 2026-12-31 at db0f05f by /audit independent: the original defect is gone. With the
response dropped at 390px and 1280px, Confirm gets 409 and no record is written. Removing the
check at `worker/routes/receipts.ts:277` makes the new D1 test fail. Left at `fixed`, not closed,
because the repair's new conflict message can mislead (F-31). Closing F-31 allows closing this.

### F-29 [P3] closed - An odometer error from the old vehicle stays after changing vehicle

**File:** src/ReceiptReviewPage.tsx:268
**Found:** 2026-12-31 by /audit independent (scope: current; lens: quality)
**Why it matters:** The odometer conflict message comes from the vehicle's own readings.
Reproduced at 390px and 1280px: confirm an Odyssey receipt with 10 miles, get "Lower than
50,000 mi logged on Dec 1, 2026.", then pick the Corolla. The message and the invalid mark stay,
although the Corolla has no such reading. A wrong vehicle is a likely cause of that error, so
the fix looks like it did not work. Confirm is not blocked and the next submit clears it.
**Suggested fix:** Clear the odometer field error when `vehicleId` changes in `ServiceForm`,
keeping the typed values.
**Resolution:** Repaired 2026-12-31 in feature 21, step 5: A vehicle change clears the odometer and Minder code errors.
Closed 2026-12-31 at db0f05f by /audit independent: at 390px and 1280px the odometer message
disappears when the vehicle changes, and the typed values stay. The next submit checks the field
again, so clearing hides nothing. No new defect found in the repair.

### F-30 [P3] closed - Review warnings may not be announced when they first appear

**File:** src/ReceiptReviewPage.tsx:189
**Found:** 2026-12-31 by /audit independent (scope: current; lens: quality)
**Why it matters:** The `role="status"` region uses `empty:hidden`, so it is `display: none`
until a warning exists (seen in the browser). Screen readers often skip a live region that
becomes visible together with its text. The warnings are still readable in page order above
Confirm. Not checked with a screen reader.
**Suggested fix:** Keep the region displayed while empty, for example by moving the spacing onto
the warning boxes, then check with VoiceOver.
**Resolution:** Repaired 2026-12-31 in feature 21, step 5: The status region stays rendered while empty. Not checked with a screen reader.
Closed 2026-12-31 at db0f05f by /audit independent: with no warnings, the empty region at
`src/ReceiptReviewPage.tsx:189` computes to `display: grid` at 390px and 1280px, and warnings
fill and clear inside it. No layout defect found. Still not checked with a screen reader.

### F-31 [P3] open - The vehicle conflict message can't be followed as written and stays after it is

**File:** src/ReceiptReviewPage.tsx:307
**Found:** 2026-12-31 by /audit independent (scope: current; lens: quality)
**Why it matters:** When the receipt's vehicle differs from the one shown, Confirm now says "Pick
the vehicle again". If the vehicle shown is the right one, picking it again does nothing, because
a select sends no change event for the value it already has. Reproduced at 390px and 1280px: the
page shows the Corolla, the receipt is on the Odyssey, and picking the Corolla sends no request.
Each Confirm would get the same 409. Picking the other vehicle and then the right one works,
but the message stays on screen after both changes succeed, until the next Confirm. It takes a lost
response or a change in another tab. Nothing is saved wrong and no typing is lost.
**Suggested fix:** Clear `formError` where `ServiceForm` already clears errors on a vehicle change
(`src/ServiceForm.tsx:116`). For the message, say to pick the other vehicle and then the right one,
or add a button that sends the shown vehicle again.
**Resolution:**
