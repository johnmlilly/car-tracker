# Independent Review

**Status:** passed
**Target commit:** 027dda8dcee66480c8994e3b507dc7acc0912319
**Base commit:** 88caf153298087fd5574583292a76954b1fef4e3
**Base ref:** main
**Spec hash:** e88b96769cc82c0c65d840274977b48fd5fa5d274f0dec963dbfe4ac5a2b06f3
**Prepared by:** claude
**Builder model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested reviewer:** claude
**Requested model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested execution:** automatic
**Requested at:** 2026-12-25T20:33:15Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** not recorded (session policy keeps model identifiers out of the repository)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-25T20:40:00Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Handoff

Review the active spec and the complete `88caf15..027dda8` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

## Commands

All commands ran in a scratch copy of the target commit.

- `npx vitest run --shard=1/2` and `--shard=2/2`: pass (32 files, 564 tests)
- `npm run lint`: pass
- `npx vite build`: pass
- `npx tsc -p <config>` for the app, node, worker, and d1test configs: pass
- `npx wrangler types --check`: pass (generated types are current)
- `npx drizzle-kit generate`: pass (no schema drift from migration 0014)
- Built Worker in the local Workers runtime with Resend replaced by a local stub: pass

## Evidence

- The built Worker sent nothing at 12:00 UTC in standard time, failed the run when the stub
  returned 500, sent the Monday digest on a repeated run with the same idempotency key, stayed
  quiet on Tuesday, and repeated overdue items the next Monday. `/api/vehicles` still returned 200.
- A near worst case (one Minder code with every service, every interval overdue, all four
  renewals) saved 23 rows. That is 69 bound values, under D1's limit of 100.
- 10 of 11 deliberate breaks in `worker/reminders.ts` failed the reminder tests. The survivor
  removes `onConflictDoNothing`, which only matters when two runs overlap.
- Recipient and API key come from secrets. Neither is in the delta, and the thrown error holds
  only Resend's status and error name.
- No skipped, focused, or placeholder tests. The overview's source hash matches the plans.

## Findings

- None from this delta. F-06 (P3) was re-examined and stays open; other open findings are P3.

## Remaining risk

- Real delivery was not verified: Resend is unreachable from this environment, so the live
  request format, idempotency behavior, domain verification, and secrets are untested.
- The live cron trigger and the remote migration were not verified.
- A failed Monday run is not retried that day. Overdue items go out the next morning, but items
  that are only due soon wait until the next Monday. The spec accepts this.
- If the email is accepted but the database write then fails, the next run can repeat it once.
- An item whose status moves back and forth, for example after a corrected odometer reading,
  counts as new again and can send a second due soon email. The spec accepts this.
