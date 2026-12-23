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
