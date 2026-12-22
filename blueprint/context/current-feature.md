# Feature: Vehicle hero redesign

**From build-plan:** feature 10
**Build attempt:** 1
**Branch:** feature/vehicle-hero-redesign

## Goal

Group the controls at the top of each vehicle page by what they do, in an obvious
order on desktop and phone, with the ODO and its source easy to read.

## Design reference

`prototypes/vehicle-hero.html` is the mockup, with switches for car, mileage state,
width, and theme. `prototypes/theme.css` copies the tokens already in
`src/index.css`, so there is nothing to port. The owner chose this "grouped by
purpose" layout on 2026-12-22:

```text
[photo]  2024 Honda Odyssey
         Interval schedule + Maintenance Minder

         ODO
         ~24,310 mi
         Estimated from 24,100 mi on Dec 1, 2026
         [Log odometer]  [Log Minder code]
         ---------------------------------------
         SERVICE
         [Add receipt]  [Add service]
         Service history >
```

On phone the photo sits on top and everything else keeps the same order.

## In scope

- Two labeled groups: **ODO** (reading, source, Log odometer, and Log Minder code
  on the Odyssey) and **Service** (Add receipt, Add service, Service history).
- Service history moves from the subtitle into the Service group.
- The ODO shows `~` when it is an estimate, with its source line directly below.

## Out of scope

- Adding, removing, or renaming actions, or changing what they open.
- Drawers, forms, the schedule grid, and service cards.
- The home page cards and their ODO.
- Due or overdue counts in the hero.
- API, schema, or mileage estimate changes.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then stop for one review.
`workflow.checkpointCommits` is `disabled`: no commits between steps; `/complete`
creates the feature commit. Run `npm test`, `npm run lint`, and `npm run build`
before the review.

## Build steps

- [ ] **1. Move the hero into its own component.** Move the header section and
  `Odometer` from `src/VehiclePage.tsx` into `src/VehicleHero.tsx`, with the
  vehicle and a callback for opening drawers as props. Keep the look unchanged.
  Done when: lint and build pass, and every hero control still opens the same
  drawer or page.
- [ ] **2. Build the ODO group.** Show the label, the mileage from
  `describeMileage`, and its source line, then Log odometer and, for Minder
  vehicles only, Log Minder code.
  Done when: an estimate shows `~` and its source, a logged reading shows its date
  without `~`, and a vehicle with no mileage shows "No mileage logged" with Log
  odometer still available.
- [ ] **3. Build the Service group.** Below a divider, show Add receipt and Add
  service, then the Service history link. Remove that link from the subtitle.
  Done when: the hero matches the design reference on both vehicles at 390px and
  1280px wide, in light and dark, with nothing cut off or scrolling sideways at
  320px.

## Files / areas

- `src/VehicleHero.tsx` - new
- `src/VehiclePage.tsx` - use the hero; keep drawer state and the schedule here
- `src/format.ts` - `describeMileage`, reused as is

## Data / contracts

No data or API changes. Existing destinations stay the same:

| Control | Opens |
|---|---|
| Log odometer | odometer drawer |
| Log Minder code | Minder drawer, only when `scheduleModel` is `minder` |
| Add receipt | `/receipts/new?vehicle=<id>` |
| Add service | add service drawer |
| Service history | `/vehicles/<id>/services` |

## Testing

- No new logic, so no new unit tests. `describeMileage` is already covered.
- No Browser tests command exists, so add no browser suite. Check the built app at
  320px, 390px, and 1280px in both themes: Odyssey and Corolla, each mileage state,
  and every control's destination.

## Notes for the AI

- Add receipt and Add service stay filled buttons. Log odometer and Log Minder code
  stay outlined. Use the default button size for all four so they are easier to tap.
- DOM order matches visual order at every width, so keyboard order does too.
- Name each group for screen readers from its visible label.
- Use existing `Button`, `Link`, `VehiclePhoto`, and slate tokens. Add no
  dependencies.
