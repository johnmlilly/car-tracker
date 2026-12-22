# Feature: Vehicle hero redesign

**From build-plan:** feature 10
**Build attempt:** 1
**Branch:** feature/vehicle-hero-redesign
**Status:** verified

## Goal

Make the vehicle page feel like an app: a short header that leads straight to
what's due, one Add menu instead of four buttons, and a bottom bar on phone for
moving between the schedule and service history.

## Design reference

`prototypes/vehicle-hero.html` is the mockup, with switches for width, car, mileage
state, due state, and theme. Its schedule cards and history rows are simplified
stand-ins; the real ones do not change. `prototypes/theme.css` copies the tokens
already in `src/index.css`, so there is nothing to port.

The owner chose this design by interview on 2026-12-22, replacing an earlier
grouped-buttons layout.

## In scope

- **Header:** photo beside the name, mileage, mileage source, and overdue / soon
  chips. On phone it is a compact row with a small photo. The schedule-type line
  goes away.
- **Mileage:** a button with a pencil icon that opens Log odometer. An estimate
  shows `~`.
- **Add menu:** Receipt, Service, Odometer, Minder code, in that order. Minder code
  shows only on Minder vehicles. It is a bottom sheet under 640px and a dropdown
  from 640px up.
- **Bottom bar, under 640px only:** Schedule, Add, History, on the vehicle page and
  its service history page.
- **From 640px up:** an Add button and a Service history link in the header. The
  service history page gets the same Add button.
- The Add menu replaces the service history page's Add service button.

## Out of scope

- Home, Receipts, and the top bar. Home keeps its floating Add receipt button.
- What the drawers and forms contain or how they save.
- Schedule cards, history rows, stats, and filters.
- Due status and mileage estimate calculations, schema changes, and migrations.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then stop for one review.
`workflow.checkpointCommits` is `disabled`: no commits between steps; `/complete`
creates the feature commit. Run `npm test`, `npm run lint`, and `npm run build`
before the review.

## Build steps

- [x] **1. Add the vehicle's schedule model to service history data.** The history
  page needs it to decide whether to offer Minder code.
  Done when: a D1 route test shows `GET /api/vehicles/:id/service-records` returning
  the right `scheduleModel` for the Odyssey and the Corolla.
- [x] **2. Build the Add menu.** One component for both pages: a bottom sheet under
  640px, a dropdown from 640px up. Receipt goes to the upload page; the rest open the
  existing drawers.
  Done when: every item opens the right place on both vehicles, the Corolla has no
  Minder code item, and the menu works with keyboard and touch.
- [x] **3. Rebuild the header.** Move it into `src/VehicleHero.tsx` with the photo,
  name, mileage button, source, chips, and the wide-screen Add button and Service
  history link. Remove the four old buttons and the subtitle.
  Done when: it matches the mockup for estimated, logged, and missing mileage, and
  shows no chips when nothing is overdue or due soon.
- [x] **4. Add the bottom bar and update service history.** Show the bar on both
  pages under 640px, with the current page marked. Replace the history page's Add
  service button with the Add menu.
  Done when: Schedule and History switch pages, adding from either page refreshes
  that page, the last card or row can scroll clear of the bar, and a
  `?record=<id>` link still lands on its expanded row.

## Files / areas

- `shared/api.ts`, `worker/routes/serviceRecords.ts` - `scheduleModel`
- `worker/routes/serviceRecords.d1.test.ts` - route coverage
- `src/format.ts`, `src/format.test.ts` - short mileage source
- `src/VehicleHero.tsx`, `src/AddMenu.tsx`, `src/VehicleBar.tsx` - new
- `src/VehiclePage.tsx`, `src/ServicesPage.tsx` - use them
- `src/VehicleDrawers.tsx` - shared by both pages

## Data / contracts

`ServiceRecordsResponse.vehicle` gains `scheduleModel: ScheduleModel`. No other
response changes.

| Mileage | Shown | Source line |
|---|---|---|
| Estimated | `~24,310 mi` | `Estimated from Dec 1, 2026` |
| Latest reading | `24,100 mi` | `Logged Dec 1, 2026` |
| None | `No mileage logged` | none |

Use the same rule as `describeMileage` to tell an estimate from a reading. The home
cards keep their longer source text.

| Add item | Opens |
|---|---|
| Receipt | `/receipts/new?vehicle=<id>` |
| Service | add service drawer |
| Odometer | odometer drawer |
| Minder code | Minder drawer |

Chips use the vehicle's existing `attention` counts.

## Testing

- Unit (`npm test`): the three mileage states in the table above.
- D1 route test: `scheduleModel` for both vehicles.
- No Browser tests command exists, so add no browser suite. Check the built app at
  320px, 390px, and 1280px in both themes: both cars, each mileage state, the menu,
  every drawer from both pages, and a `?record=<id>` link.

## Notes for the AI

- Use the installed shadcn `Drawer` for the phone sheet and `DropdownMenu` for the
  dropdown. Add no dependencies.
- Choosing an item closes the phone sheet and opens another drawer. Check that focus,
  scrolling, and taps still work after that handoff and after the drawer closes.
- `ResponsiveDrawer` keeps its phone or desktop form while open so rotating the phone
  does not lose typed input. Don't break that.
- An open sheet or drawer covers the bottom bar.
- Pages show the bar once their data loads. Loading, error, and not-found states keep
  the existing back link.
- The odometer drawer's subtitle uses mileage, which the history page doesn't load.
  Show the vehicle name there instead.
- Add page padding and scroll padding so the bar never hides the last item or the
  focused control.
- Mark the current bar item with `aria-current="page"`. The center button needs the
  accessible name "Add", and the mileage button's name must include the mileage.
- Use `StatusChip` for the chips, as the home cards do.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":6004,"specSha256":"cf9f6e8f564fb0958199f23f2c375582273a235855ca9296d48ce4db728a981c","branch":"refs/heads/feature/vehicle-hero-redesign","head":"8023ea683efa32078246ad92c0a2148c65e1116c","baseRef":"refs/heads/main","baseCommit":"c210612461d54c23701a3445865427f48d7502c1","sourceTree":"cf35fca23f0515ffdd07b59f34788d84e6b6b7b2","landing":"local-merge","absentOptional":[]} -->

## Try it now

Run or do:

Run `npm run dev`, open the Odyssey at http://localhost:5173 in a phone-width
window, tap **+**, then **Odometer**.

Expected:

The Add sheet closes and the Log odometer drawer opens. Cancel returns you to the
page with the bottom bar showing.

This proves:

The bottom bar, Add menu, and drawers work together on a phone-size screen.
