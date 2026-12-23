# Feature: Other maintenance tracking

**From build-plan:** feature 11
**Build attempt:** 1
**Branch:** feature/other-maintenance-tracking
**Status:** verified

## Goal

Show when each car last had new tires, battery, brake pads and rotors, wiper
blades, and a wheel alignment, with a link to the record. These services have no
interval, so they never become due.

## In scope

- Five new services with receipt keywords, marked as other maintenance.
- Receipt lines and manual entries can use them.
- An Other maintenance section on both vehicle pages.
- Linking past unmatched record lines to the new services when the match is obvious.

## Out of scope

- Due status, home page counts, next due, and reminders for these services.
- A "set last done" option. Work done before the app is added as a manual service
  record.
- Adding or editing services or keywords in the app.
- Bulk import (feature 12).

## Build loop

`workflow.stepReview` is `feature`: build all steps, then stop for one review.
`workflow.checkpointCommits` is `disabled`: no commits between steps; `/complete`
creates the feature commit. Run `npm test`, `npm run lint`, and `npm run build`
before the review.

## Build steps

- [x] **1. Add the services.** Add `services.kind`, then seed the five services in a
  custom migration.
  Done when: a D1 test shows exactly these five as `other`, every existing service as
  `scheduled`, and no schedule items or Minder codes for the new ones.
- [x] **2. Match receipt lines.** `matchService` tries scheduled services first and
  looks at other maintenance only when no scheduled service matches.
  Done when: unit tests cover the matching table below, existing matching tests still
  pass, and the receipt route suggests Battery for a battery line.
- [x] **3. Link past lines.** A separate migration fills in the service on existing
  unmatched lines, using the rules below.
  Done when: a D1 test runs that migration's SQL against sample lines and only the
  obvious ones change.
- [x] **4. Return last done.** Add `otherMaintenance` to `GET /api/vehicles/:id`.
  Done when: D1 tests cover no record, the newest record winning regardless of entry
  order, a newest record without mileage, falling back after a delete, and no mixing
  between cars. The home page's `attention` and `nextDue` do not change.
- [x] **5. Show the section.** Add Other maintenance below Schedule, plus icons and
  service history groups for the new services.
  Done when: both cars list all five services, each last done opens its record
  expanded in service history, and a service with no record says "No record yet".

## Files / areas

- `worker/db/schema.ts`, `migrations/` - `kind`, seed, past-line update
- `worker/db/migrations.d1.test.ts` - seed and past-line tests
- `worker/receiptExtraction.ts` and its test, `worker/routes/receipts.ts` - matching
- `shared/api.ts`, `worker/status.ts`, `worker/routes/vehicles.ts` and its D1 test -
  last done
- `src/OtherMaintenance.tsx` (new), `src/VehiclePage.tsx` - the section
- `src/format.ts` and its test - time since
- `src/history.ts` and its test, `src/serviceIcons.ts` - groups and icons

The add service and receipt review pickers already list every row in `services`, so
they need no change.

## Data / contracts

**`services.kind`**: text, `scheduled` or `other`, not null, default `scheduled`. It is
needed because some inspection services also have no schedule item.

| Service | Keywords | History group |
|---|---|---|
| New tires | `new tire`, `tire replacement`, `tire installation`, `tire mounting`, `mount and balance` | Tires |
| Battery | `battery`, `batteries` | Other |
| Brake pads and rotors | `brake pad`, `rotor`, `brake job` | Other |
| Wiper blades | `wiper` | Other |
| Wheel alignment | `alignment` | Tires |

**Matching**

| Line | Suggests |
|---|---|
| `Battery, Duralast Gold` | Battery |
| `INTERSTATE BATTERIES GROUP 35` | Battery |
| `Front brake pads and rotors` | Brake pads and rotors |
| `4 new tires` | New tires |
| `Tire rotation` | Tire rotation |
| `Brake pad inspection` | Multi-point inspection |
| `Brake fluid flush` | Brake fluid |
| `Wiper blades and battery` | nothing |

**Past lines.** Update a line only when all of these hold:

- It has no service now.
- Its text contains a keyword from exactly one other-maintenance service, ignoring
  case.
- It contains no scheduled service's keyword.
- It contains none of: `test`, `check`, `core`, `fee`, `disposal`, `clean`, `quote`,
  `declin`, `recommend`.

Only `service_items.service_id` changes. Running the SQL again changes nothing more.

**API.** `VehicleDetailResponse` gains `otherMaintenance`, all five services by name:

```ts
interface OtherMaintenanceView {
  serviceId: number
  serviceName: string
  lastDone: { recordId: number; date: string; odometer: number | null } | null
}
```

`lastDone` is the vehicle's newest record with that service: latest date, then highest
record id. Date and mileage both come from that one record.

**Display**

| Part | Rule |
|---|---|
| Last done | `Jun 3, 2025 at 21,400 mi`; date only when the record has no mileage |
| Time since | `Today`, `12 days ago`, `5 months ago`, `1 year 2 months ago`; whole calendar months, zero parts left out |
| Miles since | `~9,310 mi since`; current mileage minus the record's, never below 0; left out when either is unknown; `~` when current mileage is an estimate |

## Testing

- Unit (`npm test`): the matching table, time since (today, under a month, month end,
  exact year, singular and plural), miles since, and history groups.
- D1 tests: seed, past lines, and `otherMaintenance`, as listed in the steps.
- No Browser tests command exists, so add no browser suite. Check the built app at
  320px, 390px, and 1280px in both themes, with and without records.

## Notes for the AI

- Generate the `kind` migration with `npm run db:generate`; use custom migrations for
  the seed and the past-line update, each in its own file.
- Do not use `resolveLastDone` here. It takes the date and mileage separately, so it
  could pair a new battery's date with the old battery's mileage.
- Share the "is this an estimate" rule with `describeMileage` instead of copying it.
- Use a plain list, not schedule cards, so these don't look like items with a due
  status. Show no status chip or progress bar.
- Give each link a name that includes the service, as `ServiceCard` does.
- The last row must scroll clear of the phone bottom bar.
- The page's existing loading, error, and not-found states cover this section.
- Deploying needs `npm run db:migrate:remote` before `npm run deploy`. That is the
  owner's step.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":6640,"specSha256":"dcd3db913b61df15a8b6a74550a32e84be779d6fbe2a9f7d5df3b6e287bc8444","branch":"refs/heads/feature/other-maintenance-tracking","head":"161e73df905c86abd32dedbf79b98f160b09a66b","baseRef":"refs/heads/main","baseCommit":"b02475ee28b08d0bd6b0045ac809d8a07ba21316","sourceTree":"de330d1a3ed3276683b18043f41ba593f79fa404","landing":"local-merge","absentOptional":[]} -->

## Independent review

**Status:** passed
**Target commit:** 161e73df905c86abd32dedbf79b98f160b09a66b
**Base commit:** b02475ee28b08d0bd6b0045ac809d8a07ba21316
**Base ref:** main
**Spec hash:** dcd3db913b61df15a8b6a74550a32e84be779d6fbe2a9f7d5df3b6e287bc8444
**Prepared by:** claude
**Builder model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested reviewer:** claude
**Requested model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested execution:** automatic
**Requested at:** 2026-12-22T23:17:56Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** not recorded (session policy keeps model identifiers out of the repository)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-22T23:20:30Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `b02475e..161e73d` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `npm run lint`: pass
- `npm run build`: pass
- `npm test`: pass (26 files, 453 tests)
- `drizzle-kit generate` on a scratch copy: pass (no schema drift)
- `wrangler d1 migrations apply car-tracker --local` on a scratch copy and scratch database: pass

### Evidence

- Target, merge base, base ref, and spec hash matched, and only `review.md` differed from the target before the review.
- Migrations `0000`-`0008` were applied to a scratch SQLite database and seeded with records, then `0009`-`0011` were applied. `0009` and `0010` changed only `services`: the 12 existing rows kept their ids, names, and keywords and became `scheduled`, and five `other` rows were added.
- `0011` changed only `service_items.service_id`, and only on rows where it was null. A second run changed nothing, and the foreign key check was clean.
- The reported live line `1624525 GR 35 STD INTERSTATE BATTERIES GROUP 35 STANDARD 36MO PRORATED WARRAN` links to Battery and `BATTERY CORE` stays unmatched, in both SQLite and local D1. With the `battery` keyword alone, the first line stays unmatched.
- Among 41 sample lines, adding `batteries` changed only lines containing that word. All nine excluded words, the scheduled-keyword rule, and the two-service rule held.
- `matchService` suggests Battery for both live lines. Exclusion words apply only to past lines, as the spec says, and receipt suggestions are confirmed by the user.
- `otherMaintenance` takes date and mileage from one record, is limited to one vehicle, and leaves attention and next due unchanged. Queries are parameterized, and the feature adds no new write route.
- The built app on local D1 at 320px, 390px, and 1280px in both themes showed five rows, no horizontal overflow, and no console errors. The last row cleared the phone bar. The Battery link opened its record expanded in service history at 390px and 1280px.

### Findings

- F-13 (P3, open, updated)
- F-02, F-03, F-05 (P3, open, re-examined, unchanged status)

### Remaining risk

- The live database was not inspected. The live preview is owner-reported and used the rules before `batteries` was added, so rerun it just before applying `0011` (F-13).
- Remote D1 execution was not exercised; the evidence is local D1 and SQLite only.
- No Browser tests command is declared; browser evidence is a one-off scratch run.

## Try it now

Run or do:

Run `npm run db:migrate:local`, then `npm run dev`. Open the Corolla at
http://localhost:5173, choose Add, then Service, and save a line with Battery as
its service.

Expected:

Battery under Other maintenance changes from "No record yet" to that date, with the
time since below it. Its link opens the record expanded in service history. The
overdue and soon counts do not change.

This proves:

A service with no interval is tracked from its newest record without becoming due.
