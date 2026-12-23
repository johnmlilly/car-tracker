# Feature: Registration, inspection, and emissions tracking

**From build-plan:** feature 13
**Build attempt:** 1
**Branch:** feature/registration-inspection-and-emissions-tracking
**Status:** planned

## Goal

Show when each car's Virginia registration, safety inspection, and emissions expire,
whether each is OK, soon, or overdue, and keep past dates when one is renewed.

## In scope

- A Renewals section on each vehicle page with all three dates, each with its own
  status.
- A Renew drawer: new expiration, optional cost, optional photo or PDF.
- Past entries for each kind, with their cost and file, and a way to delete an entry.
- Emissions "not required" per vehicle.
- "Emissions needed first" on registration.
- The next expiration on each home card, and renewals in the soon and overdue counts.

## Out of scope

- Reminder emails (feature 14).
- Reading dates from photos, DMV notices, or email; any DMV lookup.
- Editing a saved entry. To fix a mistake, delete it and enter it again.
- Adding a file or cost to an entry after it is saved.
- Renewals in service history, or creating a service record from one.
- Marking registration or inspection not required.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then stop for one review.
`workflow.checkpointCommits` is `disabled`: no commits between steps; `/complete`
creates the feature commit. Run `npm test`, `npm run lint`, and `npm run build`
before the review.

## Build steps

- [ ] **1. Store renewals and compute status.** Add the `renewals` table and
  `vehicles.emissions_required`, and pure status functions in `shared/renewals.ts`.
  Done when: the migration applies in the D1 harness with both cars set to emissions
  required, and unit tests cover the status table below.
- [ ] **2. Return renewals.** Add `renewals` to `GET /api/vehicles/:id`, and
  `nextExpiration` plus the new counts to every `Vehicle`. Move the count into a pure
  helper with a unit test.
  Done when: D1 tests cover no entries, current versus past entries, emissions not
  required, and no mixing between cars; existing vehicle tests still pass.
- [ ] **3. Save, delete, and serve files.** Add the four routes below, sharing file
  checks and file response headers with receipts.
  Done when: D1 and R2 tests cover each route's success and error rows, and all
  existing receipt tests pass unchanged.
- [ ] **4. Show and renew on the vehicle page.** Add the Renewals section and drawer.
  Done when: on both cars a date can be set, renewed, and deleted, with and without a
  cost and file; the section, hero counts, and past entries update without a reload.
- [ ] **5. Show the next expiration on home.**
  Done when: each card shows its earliest current expiration, or says none are set,
  and an overdue renewal shows in the card's chip and the page summary.

## Files / areas

- `worker/db/schema.ts`, `migrations/` - table and column
- `shared/renewals.ts` (new) and its test - kinds, status, emissions first, next
- `shared/api.ts` - types below
- `worker/renewal.ts` (new) and its test - `parseRenewalInput`
- `worker/routes/renewals.ts` (new), its D1 test, `worker/index.ts` - routes
- `worker/receipt.ts`, `worker/routes/receipts.ts` - extract the shared file check and
  file response; no behavior change
- `worker/serviceRecord.ts`, `worker/validate.ts` - reuse the cents rule and message
- `worker/status.ts`, `worker/routes/vehicles.ts` and its D1 test - reads and counts
- `src/Renewals.tsx`, `src/RenewalForm.tsx` (new), `src/VehiclePage.tsx`,
  `src/VehicleDrawers.tsx` - section and drawer
- `src/HomePage.tsx` - next expiration
- `src/format.ts` and its test - month and year

## Data / contracts

**`renewals`** (generated migration)

| Column | Rule |
|---|---|
| `id` | integer key |
| `vehicle_id` | not null, references `vehicles` |
| `kind` | `registration`, `inspection`, or `emissions`; not null |
| `expires_on` | `YYYY-MM-DD`, not null; inspection stores the last day of its month |
| `cost_cents` | integer, nullable |
| `r2_key` | nullable, unique |
| `content_type` | nullable; `image/webp`, `image/jpeg`, or `application/pdf`; set exactly when `r2_key` is |

Unique on `vehicle_id`, `kind`, `expires_on`. The latest `expires_on` for a car and
kind is current; the rest are history.

**`vehicles.emissions_required`**: boolean, not null, default true. Turning it off
keeps emissions entries, so turning it back on restores them.

**Status**, using the server's Eastern date

| Case | Status |
|---|---|
| No entry | `unknown`, shown as "Not set" |
| Today is after `expires_on` | `overdue` |
| 0 to 60 days left (registration, emissions) or 0 to 30 (inspection) | `soon` |
| More than that | `ok` |

- The expiration day itself is `soon`, not `overdue`.
- **Emissions needed first:** true when emissions is required, both have a current
  date, and emissions expires on an earlier date than registration. It is a note
  beside registration's status and does not change that status.
- **Next expiration:** the earliest current date, including overdue ones. Ties go to
  registration, then inspection, then emissions. Emissions is skipped when not required.
- **Counts:** `attention.soon` and `attention.overdue` add each required kind's status
  to the service item counts. Unset kinds count as neither. `nextDue` stays services
  only.

**Types**

```ts
type RenewalKind = 'registration' | 'inspection' | 'emissions'

interface RenewalEntry {
  id: number
  expiresOn: string
  costCents: number | null
  hasFile: boolean
}

interface RenewalView {
  kind: RenewalKind
  /** False only for emissions marked not required. */
  required: boolean
  status: ItemStatus
  current: RenewalEntry | null
  /** Older entries, newest first. */
  history: RenewalEntry[]
  /** Only ever true for registration. */
  emissionsFirst: boolean
}
```

- `VehicleDetailResponse.renewals`: always three, in the order registration,
  inspection, emissions. A not-required emissions row has status `unknown`, and still
  returns its entries.
- `Vehicle.nextExpiration`: `{ kind, expiresOn, status } | null`.

**Routes.** Errors use `ErrorResponse`; bad or unknown ids return 404.

| Route | Success | Errors |
|---|---|---|
| `POST /api/vehicles/:id/renewals`, multipart | 201 `RenewalEntry` | 400 with fields, 413 too large |
| `DELETE /api/renewals/:id` | 204 | 404 |
| `GET /api/renewals/:id/file` | the file | 404 when there is no file |
| `PUT /api/vehicles/:id/emissions-required`, `{ required: boolean }` | 204 | 400 when not a boolean |

POST fields:

| Field | Rule | Message |
|---|---|---|
| `kind` | one of the three | `Choose what to renew.` |
| `expires` | `YYYY-MM-DD`; for inspection `YYYY-MM`, stored as month end. Past dates are allowed | `Enter a valid date.` / `Enter a valid month.` |
| `expires` | must be after the current date for that car and kind | `Enter a date after Jun 30, 2027.` |
| `costCents` | digits only, 0 to `MAX_CENTS`; blank or absent is null | existing amount message |
| `file` | absent or empty is no file; otherwise the receipt rules: type from bytes, 10 MB | existing file messages |

- Emissions marked not required rejects a new emissions entry with a `kind` error:
  `Emissions is marked not required.`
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
| Not required | "Not required", with a control to mark it required again |
| Drawer | Expiration, Cost (optional), Photo or PDF (optional), Save; then current and past entries with cost, a View file link, and Delete with confirm |
| Emissions drawer | also has a "Not required for this car" button that saves right away and closes the drawer |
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
  60/61 days), emissions first (earlier, same day, later, unset, not required), next
  expiration and ties, counts, `parseRenewalInput` including February month ends, and
  month formatting.
- D1 and R2: reads, all four routes, duplicate save, file cleanup when the row fails,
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

## Open questions

Neither blocks the build.

- **Counts:** the plan doesn't say whether renewals join the soon and overdue counts.
  This spec adds them, because home would otherwise say "Nothing due" with an expired
  registration.
- **DMV facts:** the plan still has a TODO to confirm which cars need emissions and
  that registration depends on it. Both start as required and can be changed in the
  app.
