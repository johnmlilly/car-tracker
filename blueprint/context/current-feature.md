# Feature: Receipt form redesign

**From build-plan:** feature 28
**Build attempt:** 1
**Branch:** feature/receipt-form-redesign
**Status:** verified

## Goal

Checking and confirming a receipt on a phone takes less scrolling, shows what the reader
missed, and leads straight to anything that needs fixing.

## Design reference

The feature 28 line in `blueprint/build-plan.md`, built from the app's existing tokens and
components in `src/index.css` and `src/components/ui/`. No new visual language.

## In scope

- **Service form (review, add, and edit):** two-row line items without cards (description,
  then service and amount); Shop at full width; Total beside the line item sum, below the
  items; a failed submit scrolls to and focuses the first error.
- **Review only:** notes on values and lines the reader missed, with a count at the top; a
  sticky bar with the line total, View receipt (phone), and Confirm; the receipt pinned
  beside the form on desktop; the Minder mismatch as two large choices above the line items.
- **Add receipt page:** vehicle tiles with photos, icons on the photo buttons, a compact
  preview with Replace, and a sticky "Upload and read" button.
- **Every form:** field borders with at least 3:1 contrast against the field and page.
- **Conflict on Confirm (F-31):** reload the receipt, keep the edits, and say what changed.

## Out of scope

- API, schema, or extraction changes.
- Other tap target and contrast fixes (feature 29), shop suggestions (feature 24), and
  blocking input during a save (F-19).

## Build loop

Build the steps in order with no pause between them. Leave passing steps uncommitted for
the final review.

## Build steps

- [x] **1. Field borders.** Add a `field-line` token for both themes and use it in `Input`
  and `NativeSelect`. Done when every form field shows it in both themes.
- [x] **2. Service form layout and error focus.** Done when the add and edit drawers save as
  before, and a failed submit focuses the first invalid field in screen order.
- [x] **3. Reader notes.** Add a pure `reviewNotes` with unit tests, and show the notes and
  the count. Done when notes clear as values are filled in.
- [x] **4. Review layout.** Sticky bar, pinned receipt, View receipt, Minder choices, and
  conflict handling. Done when the browser shows each at phone and desktop widths.
- [x] **5. Add receipt page.** Done when picking, replacing, a bad file, and upload work at
  both widths.

## Files / areas

- `src/index.css`, `src/components/ui/input.tsx`, `src/FormBits.tsx`
- `src/ServiceForm.tsx`, `src/reviewChecks.ts`, `src/ReceiptReviewPage.tsx`
- `src/ReceiptUploadPage.tsx`

## Data / contracts

No API change. Reader notes compare what was read with what is in the form now:

| Read value | Note while still unfilled |
|---|---|
| date, odometer, shop, or total is empty | "Not found on receipt" on that field |
| a line matched no service | "No match, pick a service?" on that line |
| no lines at all | "No line items found on receipt" above the lines |

The count at the top covers the same notes and disappears when none are left. Leaving a
line as "Other" is allowed, so notes never block Confirm. Missing line amounts have no note
because free items are normal; the total warning covers a wrong sum. A missing Minder code
has no note because most receipts don't print one.

When Confirm gets 409, reload the receipt: if it is confirmed, say so; if its vehicle
changed, show the current vehicle with a message by the picker and keep the edits; if the
reload fails, keep everything and say to check the connection.

## Testing

- `src/reviewChecks.test.ts`: every row of the notes table, clearing, and the count wording.
- Browser check by hand at 320px, 393px, and 1280px, in light and dark.

## Notes for the AI

- The sticky bar must not cover a focused field: use `scroll-padding-bottom`.
- PDFs open in a new tab from View receipt, because iPhone Safari shows only one page inline.
- Keep a visible or screen-reader label on every field that loses its visible one.
