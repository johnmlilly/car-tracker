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


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1654,"specSha256":"f5f8d4b857fdd9806d720ee7af9793c20fb723eee310f587ed3d4a6f8b2d2608","branch":"refs/heads/feature/registration-and-inspection-tracking","head":"ae960b727e5391766feb9b2b13ada265693c02d9","baseRef":"refs/heads/main","baseCommit":"01e383ad948c97e09d2fd3bd5d9604d8eb937972","sourceTree":"fe20065e8868bba366c626cd665954c0a9fd9d0c","landing":"local-merge","absentOptional":[]} -->

## Independent review

**Status:** passed
**Target commit:** ae960b727e5391766feb9b2b13ada265693c02d9
**Base commit:** 01e383ad948c97e09d2fd3bd5d9604d8eb937972
**Base ref:** main
**Spec hash:** f5f8d4b857fdd9806d720ee7af9793c20fb723eee310f587ed3d4a6f8b2d2608
**Prepared by:** claude
**Builder model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested reviewer:** claude
**Requested model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested execution:** automatic
**Requested at:** 2026-12-23T22:02:50Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** not recorded (session policy keeps model identifiers out of the repository)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-23T22:09:44Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `01e383a..ae960b7` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `npx vitest run --shard=1/2` and `--shard=2/2`: pass (30 files, 532 tests)
- `npm run lint`: pass
- `npm run build` in a scratch copy: pass (includes the typecheck)
- `npx wrangler d1 migrations apply DB --local` and `vite preview` in a scratch copy: pass
- Tests against 12 deliberate breaks in a scratch copy: 7 breaks failed a test, 5 did not (see Evidence)

### Evidence

- Request checked first: `HEAD`, the merge base with `main`, and the spec hash match, and only `review.md` differed from the target.
- Read the complete code and migration delta for both pieces of work, plus the Minder closing, record editing, drawer, and file preparation code it relies on.
- Migration `0013` applied over a scratch database that already held records. It moved the three wordings named in the tests and left `Brake pad inspection`, unmatched lines, and other services alone.
- Old and new matchers gave the same result for all 1,296 pairs of stored keywords that do not mention a state or safety inspection.
- Built app: a receipt line `Fee: Virginia State Inspection` suggested State inspection, and confirming it with an open B code closed the oil change but left Multi-point inspection overdue.
- Built app in Chromium at 1280px and 390px: State inspection shows in service history and under the Inspections filter, and is absent from the vehicle page. Renewals were set, renewed, and deleted; an early date and a failed save showed their errors, and the typed date was kept.
- Home, vehicle, and history pages had no sideways page scroll at 320px, 390px, and 1280px in both themes. Three screenshots were inspected.
- Breaks caught by tests: partial phrase overlap, unmatched longer phrases, migration scope, migration wording, renewal kind in the date check, duplicate save, and expiration day status.
- Breaks not caught: leftover Minder items left out of the count (F-02), a stored keyword removed (F-25), the history group for State inspection removed, and two matcher guards whose removal changed no tested result.

### Findings

- F-23 (P3) open, new
- F-24 (P3) open, new
- F-25 (P3) open, new
- F-02 re-examined, still open at P3
- None closed
- F-01, F-03, F-04, F-05, F-06, F-12, F-13, F-18, F-19, F-20, F-21, and F-22 remain open at P3 and were not re-tested in this pass

### Remaining risk

- Migrations `0012` and `0013` must be applied to remote D1 before the deploy. Without `0012`, the home page and every vehicle page fail. Remote D1 and R2 were not contacted.
- The five live descriptions were not available, so the spec's claim that all five are relabeled was checked only for the three wordings in the tests. Preview the live lines before applying `0013` (F-23, F-24).
- iPhone Safari's month picker, camera, and PDF tab were not checked, nor was a browser that shows the month field as a text box.
- Receipt reading by the live AI service was not run; the receipt check used a stored extraction.
- No Browser tests command exists, so screen behavior is covered only by manual Chromium runs.

## Try it now

Run or do:

Run `npm run db:migrate:local`, then `npm run dev`. Open the Corolla at
http://localhost:5173, choose Add, then Service, pick State inspection, and save it dated
today. Open service history and filter by Inspections.

Expected:

The record shows a State inspection chip. The schedule and Other maintenance sections on the
vehicle page do not list it.

This proves:

State inspections are kept in history without counting as a multi-point inspection.
