# Feature: Registration and inspection tracking

**From build-plan:** feature 13
**Build attempt:** 1
**Branch:** feature/registration-and-inspection-tracking
**Status:** verified

## Goal

Show when each car's Virginia registration and safety inspection expire, whether each is OK, soon, or overdue, and keep past dates when one is renewed.

## In scope

- A Renewals section on each vehicle page with both dates, each with its own
  status.
- A Renew drawer: new expiration, optional cost, optional photo or PDF.
- Past entries for each kind, with their cost and file, and a way to delete an entry.
- The next expiration on each home card, and renewals in the soon and overdue counts.

## Out of scope

- Emissions. Neither car needs a test.
- Reminder emails (feature 14).
- Reading dates from photos, DMV notices, or email; any DMV lookup.
- Editing a saved entry. To fix a mistake, delete it and enter it again.
- Adding a file or cost to an entry after it is saved.
- Renewals in service history, or creating a service record from one.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then stop for one review.
`workflow.checkpointCommits` is `disabled`: no commits between steps; `/complete`
creates the feature commit. Run `npm test`, `npm run lint`, and `npm run build`
before the review.

## Build steps

- [x] **1. Store renewals and compute status.** Add the `renewals` table and pure status functions in `shared/renewals.ts`.
  Done when: the migration applies in the D1 harness, and unit tests cover the status table below.
- [x] **2. Return renewals.** Add `renewals` to `GET /api/vehicles/:id`, and
  `nextExpiration` plus the new counts to every `Vehicle`. Move the count into a pure
  helper with a unit test.
  Done when: D1 tests cover no entries, current versus past entries, and no mixing between cars; existing vehicle tests still pass.
- [x] **3. Save, delete, and serve files.** Add the three routes below, sharing file
  checks and file response headers with receipts.
  Done when: D1 and R2 tests cover each route's success and error rows, and all
  existing receipt tests pass unchanged.
- [x] **4. Show and renew on the vehicle page.** Add the Renewals section and drawer.
  Done when: on both cars a date can be set, renewed, and deleted, with and without a
  cost and file; the section, hero counts, and past entries update without a reload.
- [x] **5. Show the next expiration on home.**
  Done when: each card shows its earliest current expiration, or says none are set,
  and an overdue renewal shows in the card's chip and the page summary.

## Files / areas

- `worker/db/schema.ts`, `migrations/` - the table
- `shared/renewals.ts` (new) and its test - kinds, status, next
- `shared/schedule.ts` - count helper; `shared/api.ts` - types below
- `worker/renewal.ts` (new) and its test - `parseRenewalInput`
- `worker/routes/renewals.ts` (new), its D1 test, `worker/index.ts` - routes
- `worker/receipt.ts`, `worker/routes/receipts.ts`, `worker/http.ts` - extract the shared file check and
  file response; no behavior change
- `worker/serviceRecord.ts`, `worker/validate.ts` - reuse the cents rule and message
- `worker/status.ts`, `worker/routes/vehicles.ts` and its D1 test - reads and counts
- `src/Renewals.tsx` (new) - section and its drawer; `src/RenewalForm.tsx` (new);
  `src/VehiclePage.tsx`
- `src/HomePage.tsx` - next expiration
- `src/format.ts` and its test - month and year

## Data / contracts

**`renewals`** (generated migration)

| Column | Rule |
|---|---|
| `id` | integer key |
| `vehicle_id` | not null, references `vehicles` |
| `kind` | `registration` or `inspection`; not null |
| `expires_on` | `YYYY-MM-DD`, not null; inspection stores the last day of its month |
| `cost_cents` | integer, nullable |
| `r2_key` | nullable, unique |
| `content_type` | nullable; `image/webp`, `image/jpeg`, or `application/pdf`; set exactly when `r2_key` is |

Unique on `vehicle_id`, `kind`, `expires_on`. The latest `expires_on` for a car and
kind is current; the rest are history.

**Status**, using the server's Eastern date

| Case | Status |
|---|---|
| No entry | `unknown`, shown as "Not set" |
| Today is after `expires_on` | `overdue` |
| 0 to 60 days left (registration) or 0 to 30 (inspection) | `soon` |
| More than that | `ok` |

- The expiration day itself is `soon`, not `overdue`.
- **Next expiration:** the earliest current date, including overdue ones. Ties go to
  registration.
- **Counts:** `attention.soon` and `attention.overdue` add each kind's status
  to the service item counts. Unset kinds count as neither. `nextDue` stays services
  only.

**Types**

```ts
type RenewalKind = 'registration' | 'inspection'

interface RenewalEntry {
  id: number
  expiresOn: string
  costCents: number | null
  hasFile: boolean
}

interface RenewalView {
  kind: RenewalKind
  status: ItemStatus
  current: RenewalEntry | null
  /** Older entries, newest first. */
  history: RenewalEntry[]
}
```

- `VehicleDetailResponse.renewals`: always two, registration then inspection.
- `Vehicle.nextExpiration`: `{ kind, expiresOn, status } | null`.

**Routes.** Errors use `ErrorResponse`; bad or unknown ids return 404.

| Route | Success | Errors |
|---|---|---|
| `POST /api/vehicles/:id/renewals`, multipart | 201 `RenewalEntry` | 400 with fields, 413 too large |
| `DELETE /api/renewals/:id` | 204 | 404 |
| `GET /api/renewals/:id/file` | the file | 404 when there is no file |

POST fields:

| Field | Rule | Message |
|---|---|---|
| `kind` | `registration` or `inspection` | `Choose what to renew.` |
| `expires` | `YYYY-MM-DD`; for inspection `YYYY-MM`, stored as month end. Past dates are allowed | `Enter a valid date.` / `Enter a valid month.` |
| `expires` | must be after the current date for that car and kind | `Enter a date after Jun 30, 2027.` |
| `costCents` | digits only, 0 to `MAX_CENTS`; blank or absent is null | existing amount message |
| `file` | absent or empty is no file; otherwise the receipt rules: type from bytes, 10 MB | existing file messages |

- A repeated save that hits the unique index returns the same "date after" 400, not a
  500, and leaves no file behind.
- Files go in the existing `RECEIPTS` bucket as `renewals/<uuid>.<ext>`. Write the file
  first, then the row; remove the file if the row fails.
- Delete the row first, then the file. If the file delete fails, log it and still
  return 204.
- The file response uses the same headers as receipt files (nosniff, sandbox except
  for PDFs, private cache).

**Screens**

| Part | Rule |
|---|---|
| Section | "Renewals", between Schedule and Other maintenance; a list styled like Other maintenance |
| Row | Name, status chip, and `Expires Jun 14, 2027`; inspection shows `Expires Jun 2027`; past dates say `Expired` |
| Unset row | "Not set" and a **Set date** button |
| Set row | **Renew** button |
| Drawer | Expiration, Cost (optional), Photo or PDF (optional), Save; then current and past entries with cost, a View file link, and Delete with confirm |
| Home card | `Next expiration`, kind, and date, with a chip when soon or overdue; "No expiration dates set" when there are none |

- Files open in a new tab, for images and PDFs.
- Photos are resized with the existing `prepareReceipt` before upload.
- Inspection uses `<input type="month">`. Browsers without it show a text box, so
  give it a `YYYY-MM` placeholder and check the format on submit.
- While saving, keep the drawer open and the form disabled. Errors sit under their
  field with `aria-invalid` and `aria-describedby`, and clear on edit. A failed save
  keeps everything entered, including the file.

## Testing

- Unit (`npm test`): status at each boundary (expiration day, day after, 30/31 and
  60/61 days), next
  expiration and ties, counts, `parseRenewalInput` including February month ends, and
  month formatting.
- D1 and R2: reads, all three routes, duplicate save, file cleanup when the row fails,
  delete when the file delete fails, and falling back to the previous date after
  deleting the current one.
- No Browser tests command exists, so add no browser suite. Check the built app at
  320px, 390px, and 1280px in both themes, with dates unset, ok, soon, and overdue.
  iPhone Safari's month picker and camera need a check on the real phone.

## Notes for the AI

- Status is computed on the server; the client only displays it.
- Only current dates get a status. Past entries never show as overdue.
- Reuse `ConfirmDelete`, `StatusChip`, `ResponsiveDrawer` (with `busy`), `FormActions`,
  `isIsoDate`, `daysBetween`, and the cents helpers.
- `submitJson` sends JSON only. Post the form with `apiRequest`, handling 400 fields
  and 413 as `ReceiptUploadPage` does.
- Every button and link name includes the kind, for example "Renew inspection".
- Deleting the current entry makes the previous one current. That is expected.
- Feature 14 will reuse `shared/renewals.ts`, but add nothing for it now.
- The remote migration must run before the next deploy.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":9014,"specSha256":"e571da37151a80d018b80f0c5d4ba84bd35dbe42809573396262d622f5e5c77a","branch":"refs/heads/feature/registration-and-inspection-tracking","head":"e6fffd877dbd607b399112e10c080da0128e93e0","baseRef":"refs/heads/main","baseCommit":"01e383ad948c97e09d2fd3bd5d9604d8eb937972","sourceTree":"171b5db69cbc7784fe5114fd3f7fe70f3e4b51eb","landing":"local-merge","absentOptional":[]} -->

## Independent review

**Status:** passed
**Target commit:** e6fffd877dbd607b399112e10c080da0128e93e0
**Base commit:** 01e383ad948c97e09d2fd3bd5d9604d8eb937972
**Base ref:** main
**Spec hash:** e571da37151a80d018b80f0c5d4ba84bd35dbe42809573396262d622f5e5c77a
**Prepared by:** claude
**Builder model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested reviewer:** claude
**Requested model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested execution:** automatic
**Requested at:** 2026-12-23T21:10:49Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** not recorded (session policy keeps model identifiers out of the repository)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-23T21:18:57Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `01e383a..e6fffd8` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `npx vitest run --shard=1/2` and `--shard=2/2`: pass (30 files, 526 tests)
- `npm run lint`: pass
- `npm run build` in a scratch copy: pass (includes the typecheck)
- `npx wrangler d1 migrations apply DB --local` and `vite preview` in a scratch copy: pass
- Tests against 16 deliberate breaks in a scratch copy: 13 breaks failed a test, 3 did not (see Evidence)

### Evidence

- Request checked first: `HEAD`, the merge base with `main`, and the spec hash match, and only `review.md` differed from the target.
- Read the complete delta, plus the drawer, delete, file preparation, and data loading code it relies on. The receipt, amount, and unique-constraint code was moved without a behavior change.
- Built app in Chromium at 1280px and 390px: set, renew, and delete; blank date; early date; wrong file type; failed save keeping the date, cost, and file; slow save with Escape and outside clicks; file link in a new tab; falling back to the previous date. All behaved as the spec says except F-21 and F-22.
- Section, drawer, and home page loaded at 320px, 390px, and 1280px in both themes with no sideways page scroll. A sample of the screenshots was inspected.
- Breaks caught by tests: status boundaries, sort order, ties, renewals left out of the counts, vehicles mixed, kinds or vehicles ignored in the date check, no date check, no file cleanup, no duplicate handling, no catch on file delete, and sandboxed PDFs.
- Breaks not caught: leftover Minder items left out of the count (F-02); `<` for `<=` in the date check, which changes nothing because the unique index returns the same error; and no content type stored on the bucket object, which nothing reads.

### Findings

- F-02 (P3) reopened: the count helper is tested, but leaving Minder items out of it still passes
- F-21 (P3) open, new
- F-22 (P3) open, new
- F-05 and F-20 re-examined, still open at P3
- None closed
- F-01, F-03, F-04, F-06, F-12, F-13, F-18, and F-19 remain open at P3 and were not re-examined in this pass

### Remaining risk

- Migration `0012` must be applied to remote D1 before the deploy. Without it, every vehicle page and the home page fail. Remote D1 and R2 were not contacted.
- iPhone Safari's month picker, camera, and PDF tab were not checked. Neither was a browser that shows the month field as a text box; that path was only read.
- No Browser tests command exists, so the drawer behavior is covered only by manual Chromium runs.

## Try it now

Run or do:

Run `npm run db:migrate:local`, then `npm run dev`. Open a car at http://localhost:5173,
find Renewals, choose Set date for registration, and save a date a month ago. Then choose
Renew and save a date next year. Then open Renew again and delete the new date.

Expected:

The first save shows Overdue on the car and its home card. The renewal shows OK and keeps
the old date under Saved dates. Deleting the new date makes the old one current again.

This proves:

A renewal saves with the right status, keeps its history, and counts on the home page.
