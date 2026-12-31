# Feature: Mileage fallback for services without an odometer

**From build-plan:** feature 20
**Build attempt:** 1
**Branch:** feature/mileage-fallback-for-services-without-an-odometer
**Status:** verified

## Goal

A service saved without an odometer resets the miles countdown as well as the date,
using the estimated mileage on its date, so it stops showing overdue by miles.

## In scope

- Estimate a vehicle's mileage on a past date from its readings.
- Use that estimate for schedule items whose record has no odometer, marked as
  estimated in the API and on the service card.
- When no estimate is possible, drop the outdated miles and ask for the reading on
  the service card, linked to the record.

## Out of scope

- Saving estimates: no odometer log, record, or schema change.
- Baselines without an odometer, and Other maintenance rows (never due).
- The add, edit, and review forms (features 21, 24, and 28).
- Minder due rules (feature 23).

## Build loop

`workflow.stepReview` is `feature` and `workflow.checkpointCommits` is `disabled`:
build all steps, then stop for one review. Run `npm test`, `npm run lint`, and
`npm run build` before the review.

## Build steps

- [x] **1. Estimate and resolve.** Add `estimateMileageOn` and `fillMissingMileage` to
  `shared/mileage.ts`, and extend `resolveLastDone` per Data / contracts.
  Done when: unit tests cover every row of both tables below.
- [x] **2. Use it in vehicle status.** Fill record mileage in `statusByVehicle` from the
  readings it already loads, and add the two fields to `ScheduleItemView`.
  Done when: a D1 route test shows an item that was overdue by miles become OK after
  a record without an odometer, with no reading stored, and shows the record to fix
  when no estimate is possible.
- [x] **3. Show it on the service card.** Put `~` before estimated last done, next due,
  and progress bar miles. Show an "Add mileage" link to the record when it is needed.
  Done when: browser screenshots at phone and desktop size show both states, and the
  link opens that record in service history.

## Files / areas

- `shared/mileage.ts`, `shared/schedule.ts`, `shared/api.ts`, and their tests
- `worker/status.ts`, `worker/routes/vehicles.d1.test.ts`
- `src/format.ts`, `src/ServiceCard.tsx`, and format tests
- Fixtures: `shared/scheduleView.test.ts`, `worker/minder.test.ts`

## Data / contracts

Mileage on a service date:

| Readings | Mileage |
|---|---|
| One or more on that date | the highest of them |
| Before and after | straight line between the nearest two, rounded |
| Only before | `estimateMileage` as of that date (latest reading when there is no rate) |
| None on or before | none; guessing backward could hide a late service |

Last done miles:

| Situation | Result |
|---|---|
| Several known values | highest; an actual value wins a tie with an estimate |
| Newest record has no mileage and no estimate, and every known value is older or undated | miles null, and that record is flagged |
| Same, but a date-only baseline is later than that record | miles null, no flag |
| A known value is dated on or after that record | the known value, no flag |

`ScheduleItemView` gains:

- `lastDoneOdometerEstimated: boolean` - `lastDoneOdometer` is an estimate.
- `needsMileageRecordId: number | null` - record to add an odometer to; null when the
  item has no miles interval.

Date, `lastDoneRecordId`, and the date-based due point do not change. Status with no
miles follows the date alone, or is `unknown` ("Needs mileage") without a months interval.
Estimates are computed on each request, so a later reading refines them.

## Testing

- Unit: both tables, input order, and existing last done cases.
- D1 route: the false overdue case, nothing written to `odometer_logs`, and the flag.
- Browser: seeded local copy, screenshots of the card states and the link.

## Notes for the AI

- `~` is the app's existing mark for estimated mileage.
- `shared/mileage.ts` imports `shared/schedule.ts`; do not import the other way.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":4023,"specSha256":"ee586f61db6b107b7f25dca3c36d27645beea6a4d426fa2b8d644bd010d06e4e","branch":"refs/heads/feature/mileage-fallback-for-services-without-an-odometer","head":"f088b968e16e7242799009b2be24eead90eeed55","baseRef":"refs/heads/main","baseCommit":"2bb724afddf322ad5f221b8c881ad0b3c9602590","sourceTree":"5545626a9c4770c10f1cceed2743d51538c3e416","landing":"local-merge","absentOptional":[]} -->

## Try it now

Run or do:

Run `npm run db:migrate:local`, then `npm run dev`. Open a car at http://localhost:5173
that has odometer readings. Add a service dated after the first reading and leave the
odometer blank. Then add another kind of service dated before the first reading, also
without an odometer.

Expected:

The first card shows last done and next due with `~` miles and a reset countdown. The
second card says the last service has no mileage and offers Add mileage, which opens
that record.

This proves:

A service saved without an odometer resets the miles countdown, or asks for the reading
when it can't be estimated.
