# Independent Review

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

## Handoff

Review the active spec and the complete `01e383a..e6fffd8` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

## Commands

- `npx vitest run --shard=1/2` and `--shard=2/2`: pass (30 files, 526 tests)
- `npm run lint`: pass
- `npm run build` in a scratch copy: pass (includes the typecheck)
- `npx wrangler d1 migrations apply DB --local` and `vite preview` in a scratch copy: pass
- Tests against 16 deliberate breaks in a scratch copy: 13 breaks failed a test, 3 did not (see Evidence)

## Evidence

- Request checked first: `HEAD`, the merge base with `main`, and the spec hash match, and only `review.md` differed from the target.
- Read the complete delta, plus the drawer, delete, file preparation, and data loading code it relies on. The receipt, amount, and unique-constraint code was moved without a behavior change.
- Built app in Chromium at 1280px and 390px: set, renew, and delete; blank date; early date; wrong file type; failed save keeping the date, cost, and file; slow save with Escape and outside clicks; file link in a new tab; falling back to the previous date. All behaved as the spec says except F-21 and F-22.
- Section, drawer, and home page loaded at 320px, 390px, and 1280px in both themes with no sideways page scroll. A sample of the screenshots was inspected.
- Breaks caught by tests: status boundaries, sort order, ties, renewals left out of the counts, vehicles mixed, kinds or vehicles ignored in the date check, no date check, no file cleanup, no duplicate handling, no catch on file delete, and sandboxed PDFs.
- Breaks not caught: leftover Minder items left out of the count (F-02); `<` for `<=` in the date check, which changes nothing because the unique index returns the same error; and no content type stored on the bucket object, which nothing reads.

## Findings

- F-02 (P3) reopened: the count helper is tested, but leaving Minder items out of it still passes
- F-21 (P3) open, new
- F-22 (P3) open, new
- F-05 and F-20 re-examined, still open at P3
- None closed
- F-01, F-03, F-04, F-06, F-12, F-13, F-18, and F-19 remain open at P3 and were not re-examined in this pass

## Remaining risk

- Migration `0012` must be applied to remote D1 before the deploy. Without it, every vehicle page and the home page fail. Remote D1 and R2 were not contacted.
- iPhone Safari's month picker, camera, and PDF tab were not checked. Neither was a browser that shows the month field as a text box; that path was only read.
- No Browser tests command exists, so the drawer behavior is covered only by manual Chromium runs.
