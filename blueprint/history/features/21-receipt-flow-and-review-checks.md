# Feature: Receipt flow and review checks

**From build-plan:** feature 21
**Build attempt:** 1
**Branch:** feature/receipt-flow-and-review-checks
**Status:** verified

## Goal

A receipt that reads successfully opens straight in review, where a wrong receipt can be
deleted, a wrong vehicle can be changed, and a likely mistake is pointed out before Confirm.

## In scope

- Go to the review screen after a successful read, from upload and from "Read receipt" on
  the receipts list.
- Delete a receipt that is in review, from the review screen and the receipts list.
- Change the vehicle of a receipt in review without losing edits to the form.
- Two warnings on the review screen, from plain code, that never block Confirm:
  line items that don't add up to the total, and a saved record with the same vehicle,
  date, and total.
- A failed file delete no longer reports a deleted receipt as not deleted (F-03), since
  the review screen would otherwise be stuck on a receipt that is gone.

## Out of scope

- The review form redesign, vehicle tiles, and sticky Confirm (feature 28).
- Warnings on the manual add and edit forms.
- Changing the vehicle of a pending or confirmed receipt, and reviewing a receipt that has
  no vehicle.
- New Claude calls, stored fields, or migrations.

## Build loop

Build the steps in order with no pause between them. Leave passing steps uncommitted until
the review checkpoint.

## Build steps

- [x] **1. API: delete and change vehicle in review.** Allow delete while `pending` or
  `review`, with a best-effort file delete. Add `PUT /api/receipts/:id/vehicle`. Add
  `vehicles` and `existingRecords` to the receipt detail. Done when D1 route tests cover
  each status, bad input, the changed detail, and a failing file delete.
- [x] **2. Review checks.** Add pure `totalMismatch` and `findDuplicate` in
  `src/reviewChecks.ts`. Done when unit tests cover matching, blank, and invalid values.
- [x] **3. Go to review after a read.** Upload and "Read receipt" open the review screen
  after a read, unless the user already left the page. A failed read behaves as before.
  Done when both paths are seen in the browser.
- [x] **4. Review screen.** Add the vehicle picker, Delete, and the warnings above Confirm.
  Done when the browser shows edits kept after a vehicle change, both warnings appearing
  and clearing as values change, Confirm working with warnings showing, and delete
  returning to the receipts list, at phone and desktop widths.
- [x] **5. Review repairs.** Confirm sends the vehicle shown and gets 409 when the receipt
  has another one (F-28). A vehicle change clears odometer and Minder code errors (F-29).
  The warnings region stays rendered while empty (F-30). Done when a D1 test covers the
  mismatch and the browser shows a lost vehicle-change response can't save to the wrong car.

## Files / areas

- `worker/routes/receipts.ts`, `worker/receipt.ts`, `shared/api.ts`
- `src/reviewChecks.ts`, `src/ReceiptReviewPage.tsx`, `src/ServiceForm.tsx`
- `src/ReceiptUploadPage.tsx`, `src/ReceiptsPage.tsx`
- Tests beside them

## Data / contracts

`DELETE /api/receipts/:id`

| State | Result |
|---|---|
| pending or review | 204; row deleted, then the file; a file error is logged only |
| confirmed | 409 `Confirmed receipts can't be deleted.` |
| unknown or invalid id | 404 |

`PUT /api/receipts/:id/vehicle` with `{ vehicleId: number }`

| State | Result |
|---|---|
| review | 200 with the full `ReceiptDetail` for the new vehicle; the same vehicle is fine |
| pending or confirmed | 409 `Only receipts in review can change vehicle.` |
| missing, non-integer, or unknown vehicle | 400 with `fields.vehicleId` |
| unknown or invalid id | 404 |

`ReceiptDetail` gains:

- `vehicles: { id, name }[]`, ordered by id
- `existingRecords: { id, date, totalCents }[]`: the receipt vehicle's records that have a
  total, newest first; empty when the receipt has no vehicle

Checks, using the values in the form as typed:

- Total: compares in cents. Silent when the total is blank, no line has an amount, or any
  of them is invalid. Blank line amounts count as zero.
- Duplicate: same vehicle, date, and total in cents. Silent when the total is blank or
  invalid. The newest match is linked and opens in a new tab, so edits are kept.

`POST /api/receipts/:id/confirm` also requires `vehicleId`, the vehicle shown at review.
409 `This receipt's vehicle changed.` when it is missing or isn't the receipt's vehicle.

Changing the vehicle resets only the Minder code choice, because the open code belongs to
the vehicle. Confirm waits while a vehicle change is being saved, and the picker is
disabled while Confirm is saving. A failed change keeps the old vehicle and shows a message.

## Testing

- `worker/routes/receipts.d1.test.ts` and `receiptConfirm.d1.test.ts`: the tables above,
  including the vehicle input.
- `src/reviewChecks.test.ts`: both checks.
- Browser check by hand with a stored extraction in place of a real Claude read.

## Notes for the AI

- Reading can take several seconds. A read that finishes after the user left the page must
  not pull them away from a form they are editing.
- Tax often explains a mismatch, so the wording must not claim an error.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":5233,"specSha256":"3199955909c7e0c4bfd46f92f4019e4d5b50fd829a558916ea77997e5471f2a1","branch":"refs/heads/feature/receipt-flow-and-review-checks","head":"36a8cf106d9c731ec4c9ec0e4c002354a369610d","baseRef":"refs/heads/main","baseCommit":"e3be60ecffbdf612c17b29c9d9daa9e58e3a295f","sourceTree":"81cddfe6922b75800641adc352f14ea3dec4015a","landing":"local-merge","absentOptional":[]} -->

## Findings

### 21/F-03 [P3] closed - Receipt delete reports failure after the row is already gone when R2 delete fails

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

### 21/F-29 [P3] closed - An odometer error from the old vehicle stays after changing vehicle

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

### 21/F-30 [P3] closed - Review warnings may not be announced when they first appear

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

## Independent review

**Status:** passed
**Target commit:** db0f05fc80d83fab0194f0f4f7cd83c887abbe00
**Base commit:** e3be60ecffbdf612c17b29c9d9daa9e58e3a295f
**Base ref:** main
**Spec hash:** 3199955909c7e0c4bfd46f92f4019e4d5b50fd829a558916ea77997e5471f2a1
**Prepared by:** claude
**Builder model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested reviewer:** claude
**Requested model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested execution:** automatic
**Requested at:** 2026-12-31T02:57:14Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** not recorded (session policy keeps model identifiers out of the repository)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-31T03:01:59Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `<base>..<target>` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `npx vitest run worker --shard=1/2`: pass (210 tests)
- `npx vitest run worker --shard=2/2`: pass (189 tests)
- `npx vitest run src shared obsidian-plugin`: pass (267 tests)
- `npm run lint`: pass
- `npm run build`: pass

### Evidence

- All commands and the app ran in a scratch copy of the target commit, with local D1 and R2 and no
  real receipt reading.
- Six mutations of `worker/routes/receipts.ts` each failed the route tests: the vehicle mismatch
  and missing vehicle checks, the review-only vehicle change, the total filter, the record order,
  and the caught file delete.
- Playwright at 390px and 1280px: edits kept after a vehicle change, both warnings appearing and
  clearing, Confirm working after a conflict, delete returning to the list, and
  a lost vehicle-change response getting 409 with no record saved.
- Playwright at both widths, with the read request stubbed: upload and the list open review after
  a read, leaving the page early is not interrupted, and a failed upload read returns to the list.

### Findings

- F-31 (P3, new, open)
- F-28 (P2, stays fixed: the original defect is gone, but the repair introduced F-31)
- F-29 (P3, closed)
- F-30 (P3, closed)

### Remaining risk

- A vehicle change that lands between Confirm's check and its write is not caught. The record still
  goes to the vehicle shown, but the receipt row can keep the other one. Read in the code, not run.
- Warning announcements were not checked with a screen reader.
- Real receipt reading and Safari on an iPhone were not run.

## Try it now

Run or do:

Put your `ANTHROPIC_API_KEY` in `.dev.vars`, run `npm run db:migrate:local`, then
`npm run dev`. Open http://localhost:5173/receipts/new, pick a vehicle, and upload a receipt.
In review, change the total, then change the vehicle.

Expected:

The receipt opens in review as soon as it is read. A total that differs from the line items
shows a warning above Confirm, and Confirm still works. Changing the vehicle keeps your edits.

This proves:

A read receipt goes straight to review, where the vehicle can be corrected and likely
mistakes are pointed out without blocking.
