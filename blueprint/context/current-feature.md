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
