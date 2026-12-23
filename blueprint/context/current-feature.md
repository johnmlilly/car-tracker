# Fix: Separate state inspections from multi-point inspections

**Type:** Fix
**Status:** verified
**Branch:** feature/registration-and-inspection-tracking (added to feature 13's pull request, owner decision 2026-12-23)

## The problem

Virginia state inspections on receipts are matched to Multi-point inspection because its
keywords include "inspection". The live database has five such lines on four records. A
state inspection could then close a multi-point inspection opened by a Minder B code.

## The fix

- Migration `0013`: add a State inspection service with no interval and no Minder code, and
  move past lines from Multi-point inspection when they say "state inspection" or "safety
  inspection". Nothing else moves.
- `matchService`: a longer matched phrase beats a keyword inside it. "Brake pad inspection"
  and other plain inspections still match Multi-point inspection.
- Service history: State inspection is in the Inspections group with its own icon.

Must not break: State inspection never becomes due and is not listed under Other
maintenance. The expiration date stays in Renewals, entered by hand.

Out of scope: setting the expiration date from a receipt.

## Build steps

1. [x] **State inspection service.** Make the changes above with matcher and migration tests.
   *Done when:* `npm test`, `npm run lint`, and `npm run build` pass, and the migration
   relabels all five live descriptions in a local copy.

## Verify

- Matcher and migration tests pass.
- Service history shows a state inspection as State inspection under the Inspections filter.
- The vehicle page's schedule and Other maintenance sections do not list it.
