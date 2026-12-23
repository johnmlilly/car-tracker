# Independent Review

**Status:** passed
**Target commit:** 5b8b667554c13ecc28e4b157caf6f5980e33838c
**Base commit:** 1d63634f2c8ffd53b6130fa795456b137eea7ba1
**Base ref:** main
**Spec hash:** bb0fa7946e1ccf51bc14cfda9edde99731523e607e33e75d281bbc570963d2f7
**Prepared by:** claude
**Builder model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested reviewer:** claude
**Requested model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested execution:** automatic
**Requested at:** 2026-12-23T20:09:07Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** not recorded (session policy keeps model identifiers out of the repository)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-23T20:17:11Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Handoff

Review the active spec and the complete `1d63634..5b8b667` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

## Commands

- `npm run lint`: pass
- `npm run build`: pass (includes the typecheck)
- `npm test`: pass (27 files, 473 tests)
- `npm run db:migrate:local`, `npm run build`, and `vite preview` in a scratch copy: pass
- Focused edit, service record, and Minder unit tests against 12 deliberate breaks in a scratch copy: 11 breaks failed a test, 1 did not (see Evidence)

## Evidence

- Request checked first: `HEAD`, the merge base with `main`, and the spec hash match, and only `review.md` differed from the target.
- Read the complete delta, plus the schema, status, odometer, and receipt confirm code it relies on. Create, delete, and receipt confirm keep their statements and order after the refactor.
- Edit batch order is safe for foreign keys: release Minder items, hand over, delete the reading and lines, update the record, insert lines and reading, close items. Thirty lines bind 90 parameters.
- Built app at 1280px and 390px: manual and receipt edits, Cancel, field error, failed save, slow save with dismissal attempts, a second edit during a slow refresh, a move to another year, and a row dropped by the filter. All behaved as the spec says.
- Breaks caught by tests: wrong handover list, missing vehicle filters (2), manual readings skipped, own reading counted, bound record id, statements run one at a time, same-day code closed, own lines kept as candidates, odometer column not saved, and no handover on delete.
- Break not caught: removing the `closed_by_service_item_id IS NULL` guard when closing items. It only matters when two saves overlap, and it predates this feature, so it is not a finding.
- F-17 repair confirmed by rerunning its scenarios.

## Findings

- F-17 closed
- F-18 (P3) open, new
- F-19 (P3) open, new
- F-20 (P3) open, new
- Earlier P3 findings F-01 to F-06, F-12, and F-13 remain open and were not re-examined in this pass

## Remaining risk

- No Browser tests command exists, so the drawer, focus, and slow-save behavior is covered only by manual browser runs in Chromium, not iPhone Safari.
- A save has no client timeout. If a request hangs, the drawer stays open until the browser gives up or the page is reloaded.
- Edits are last write wins across tabs or devices, which is reasonable for one user.
- Remote D1 was not contacted. The parameter limit was exercised on local D1 only.
