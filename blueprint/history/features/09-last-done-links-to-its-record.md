# Feature: Last done links to its record

**From build-plan:** feature 9
**Build attempt:** 1
**Branch:** feature/last-done-links-to-its-record
**Status:** verified

## Goal

From a service card on a vehicle page, open the service record behind its "Last
done" line: the service history page, scrolled to that record with its row
expanded.

## In scope

- The API names the record that supplied each schedule item's last done date.
- The last done line on a service card becomes a link when there is such a record.
- The service history page accepts a target record in its URL, expands it, and
  scrolls to it.

## Out of scope

- Any change to how last done, next due, or status is calculated.
- Links from Minder-only cards (they show no last done line), home cards, or the
  receipts pages.
- Feature 10 (hero redesign) and feature 11 (Other maintenance). Feature 11 can
  reuse the same URL.
- Schema changes or migrations.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then stop for one review.
`workflow.checkpointCommits` is `disabled`: no commits between steps; `/complete`
creates the feature commit. Run `npm test`, `npm run lint`, and `npm run build`
before the review.

## Build steps

- [x] **1. Return the record behind last done.** Extend `resolveLastDone` to take
  record ids and return `lastDoneRecordId`, following the rules in Data /
  contracts. In `worker/status.ts`, replace the `max()` / `groupBy` query with one
  that selects each matching record's id, date, and odometer, and collect all of
  them per vehicle and service, since the grouped query can't say which record
  held the latest date. Add the field to `ScheduleItemView` and update test
  fixtures that build one.
  Done when: unit tests cover the selection rules, a D1 route test shows
  `GET /api/vehicles/:id` returning the right id, and existing last done, due, and
  status tests pass with unchanged expected dates and miles.
- [x] **2. Open history at a record.** Add `recordParam(search)` to `src/route.ts`
  with the same strict id check as `vehicleParam` (share one helper). On first
  load, `ServicesPage` starts with the target row expanded, scrolls it into view,
  and focuses its toggle button.
  Done when: `recordParam` tests pass, and opening
  `/vehicles/:id/services?record=<id>` lands on the expanded row, while a missing,
  malformed, or unknown id shows the normal page from the top.
- [x] **3. Link the last done line.** In `ServiceCard`, wrap the last done value in
  `Link` when `lastDoneRecordId` is set; otherwise keep the plain text.
  Done when: a card whose date came from a record opens that record, a
  baseline-only card and a "Not set" card show plain text, and the edit button
  still opens its drawer.

## Files / areas

- `shared/schedule.ts`, `shared/schedule.test.ts` - `resolveLastDone`
- `shared/api.ts` - `ScheduleItemView`
- `worker/status.ts` - record query and item view
- `worker/routes/vehicles.d1.test.ts` - route coverage
- `worker/minder.test.ts`, `shared/scheduleView.test.ts` - fixtures
- `src/route.ts`, `src/route.test.ts` - `recordParam`
- `src/App.tsx`, `src/ServicesPage.tsx`, `src/HistoryRow.tsx` - target row
- `src/ServiceCard.tsx`, `src/VehiclePage.tsx` - link

## Data / contracts

`ScheduleItemView` gains:

```ts
/** Record that supplied `lastDoneDate`; null when the baseline did or it isn't set. */
lastDoneRecordId: number | null
```

Date and miles are resolved separately today, so they can come from different
places. The link follows the date:

| Situation | `lastDoneRecordId` |
|---|---|
| No records | null |
| Newest record is later than the baseline date, or there is no baseline date | that record |
| Newest record has the same date as the baseline | that record |
| Baseline date is later than every record, even if a record supplied the miles | null |
| Several records share the newest date | highest id (listed first in history) |

- URL: `/vehicles/:id/services?record=<serviceRecordId>`. The id is a positive
  integer. The page looks it up only in the records already loaded for that
  vehicle, so an id from another vehicle counts as unknown.
- The history API and its response do not change.

## Testing

- Unit (`npm test`): every row of the table above, records in any order, and a
  newest record with no odometer; `recordParam` valid and rejected values.
- D1 route test: two records for one service return the newer record's id, a
  baseline-only item returns null, and deleting the newer record moves the id to
  the older one.
- UI: no Browser tests command exists, so add no browser suite. Check by hand or
  with screenshots at phone and desktop width.
- Baseline before this feature: 415 tests, lint, and build all pass.

## Notes for the AI

- Records load after navigation, and `navigate` scrolls to the top first. Scroll
  once the target row has mounted, not on navigation.
- Scroll and focus only once per visit. Adding or deleting a service refreshes the
  data and must not jump the page back. Check how `useApi` refresh treats mounted
  children.
- Focus with `preventScroll: true` so it doesn't fight the scroll. Use an instant
  scroll that leaves the whole row visible; no animation is needed.
- After the target loads, the row behaves like any other: it can be collapsed,
  filtered out, or deleted.
- The link's visible text stays the date and miles. Give it an accessible name that
  includes that text and the service name.
- Use the existing `Link` component and slate tokens. Add no dependencies.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":5519,"specSha256":"855d77a7baadc2759ec089b0a98206c9a76feab0961021447ef98f98cf0270d0","branch":"refs/heads/feature/last-done-links-to-its-record","head":"504b919b3c12dd2b80fe8d17ced0148ec3cfef01","baseRef":"refs/heads/main","baseCommit":"99a814e8ffd4d113871b1c11a2229f4fc24491ab","sourceTree":"3ea8dfceb7a9d535aa2cf8c34a968711803cd927","landing":"local-merge","absentOptional":[]} -->

## Try it now

Run or do:

Run `npm run dev` and open a vehicle at http://localhost:5173. Use **Add service** to
save a tire rotation dated today, then click the date on the Tire rotation card's
"Last done" line.

Expected:

Service history opens at today's record, with its row expanded.

This proves:

The card links to the record that set its last done date.
