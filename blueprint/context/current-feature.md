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
