# Build Plan

Features in build order. Details come later in `/feature`. Run `/overview` when
both planning docs are ready; it adds tracking numbers and checkboxes if needed.
Do not renumber completed features; their archived specs refer to these IDs.

## Your features

### Milestone 1 - Know what's due

- [x] 1. **Vehicles and schedules foundation** - D1 schema and seed data (vehicles, canonical services, Corolla intervals, Odyssey Minder lookup), deployed to workers.dev behind Cloudflare Access with a home screen showing both vehicle cards
- [x] 2. **Corolla baselines and status** - enter "last done" per item; compute next due and OK / soon / overdue
- [x] 3. **Odometer logging and mileage estimate** - log readings and estimate current mileage from driving rate
- [x] 4. **Odyssey Minder code logging** - Odyssey gets the same interval schedule as the Corolla (tire rotation every 5,000 mi); log a code shown by the car and open its due items as overdue; worse of interval and Minder status wins
- [x] 5. **Manual service entry** - record a service with line items; each confirmed record closes only the items it covers

### Milestone 2 - Receipts

- [x] 6. **Receipt upload** - camera or file capture, client-side resize, stored in R2
- [x] 7. **Receipt reading and review** - `extractReceipt()` with Haiku 5.5, keyword mapping to services, side-by-side review, Minder code mismatch flag
  - [x] 7a. **Receipt reading** - read each receipt with `extractReceipt()` (Haiku 5.5) right after upload, validate the output, map line items to services by keyword, store it, and move the receipt to review; retry when reading fails
  - [x] 7b. **Receipt review and confirm** - receipt image beside editable fields, Minder code mismatch flag, Confirm writes the service record linked to its receipt; add a Transmission fluid schedule item to the Corolla only (60,000 mi / 72 months)
- [x] 8. **UI refresh** - muted slate theme (flat slate-blue accent, system font with tabular numbers, lucide icons), light by default with a Light/Dark choice in a settings menu saved per device; adopt shadcn/ui as the component base (copied into `src/components/ui/`: Button, Badge, Input, Select, Sheet and Drawer for the side drawer and phone bottom sheet, Dialog for the receipt viewer, Table), themed with the slate tokens; last done, add service, odometer, and Minder code inputs open in a side drawer (bottom sheet on phone); service cards in a 2-column grid, most urgent first, with countdown and progress bar; home vehicle cards with bundled photos, ODO, overdue/soon chips, next due item; odometer and Minder pages fold into drawers; per-vehicle service history page (full list grouped by year: date, work done with service tags, shop, miles, cost; search and service filters; row expands to line items; receipt thumbnails open images in a viewer and PDFs in a new tab); whole app restyled. Design reference: `prototypes/`
- [x] 9. **Last done links to its record** - on each vehicle page, the last done line on a service card links to the service record that set it, opening the service history page scrolled to that record with its row expanded; a baseline-only last done stays plain text
- [x] 10. **Vehicle hero redesign** - rework the vehicle page header so its many controls (add receipt, add service, log odometer, log Minder code, service history) are grouped by what they do and flow in an obvious order on desktop and phone, with the ODO and its source easy to read
- [x] 11. **Other maintenance tracking** - non-regular services with no interval (new tires, battery, brake pads and rotors, wiper blades, wheel alignment) become canonical services with receipt keywords; line items can map to them; each vehicle page shows an Other maintenance section with when each was last done (date, miles, time and miles since) and a link to that record; no due status or reminders
- [x] 12. **Edit service records** - change a saved record from the service history page, manual or from a receipt: date, odometer, shop, total, and line items with their services and amounts; last done, the record's odometer reading, and the Minder items it closed stay in step with the edit

### Milestone 3 - Renewals and reminders

- [x] 13. **Registration and inspection tracking** - each vehicle page gets a section with the Virginia registration and safety inspection expiration dates, entered by hand from the sticker or DMV notice; each is independent with its own OK / soon / overdue status (soon: 60 days for registration, 30 for inspection), and inspection is month and year and expires at month end; renewing enters a new date and keeps the old one as history, with optional cost and photo or PDF; home cards show the next expiration, and both dates count in the soon and overdue chips
- [x] 31. **Obsidian live view** - an Obsidian plugin shows each car's mileage, what's due, renewals, and recent service in vault notes from the existing API: a table for the dashboard and a full panel for each car's note, with a saved copy for offline viewing; capture and edits stay in the app; Cloudflare service tokens become read-only. Independent of 14; needs 13 only. Draft spec and mockups: `prototypes/obsidian-live-view/`
- [x] 14. **Email reminders** - Resend weekly digest (Monday 8am Eastern, only when something is overdue or newly due soon), next-morning overdue alert; covers service items, registration, and inspection

### Milestone 5 - Trust and ease of use

Comes before Milestone 4 in build order. Numbers continue from 19 because existing
IDs are never renumbered.

- [x] 20. **Mileage fallback for services without an odometer** - a record saved without an odometer currently resets only the date, so the service can still show overdue by miles; use the estimated mileage on the service date for its miles countdown, marked as estimated and never saved as an odometer reading; when no estimate is possible, ask for a reading
- [x] 21. **Receipt flow and review checks** - after a successful read, go straight to the review screen instead of the receipts list; allow deleting a receipt or changing its vehicle while it is in review; warn, without blocking Confirm, when line items don't add up to the total or when a record with the same vehicle, date, and total already exists; the checks are plain code with no extra Claude API calls
- [ ] 28. **Receipt form redesign** - build together with or right after feature 21, which changes the same screens. Review form: compact two-row line items (full-width description, then service and amount); notes on values the reader missed ("Not found on receipt") and unmatched lines ("No match, pick a service?") with a count at the top; sticky bar with the line total and Confirm; a failed submit scrolls to and focuses the first error; the receipt stays in reach (pinned beside the form on desktop, "View receipt" button on phone, PDFs still open in a new tab); the Minder mismatch question moves above the line items as two large choices with its error beside it; Shop at full width and Total beside the line item sum; clearer field borders. Add receipt page: vehicle tiles with the car photos, icons on the photo buttons, a compact preview with Replace after choosing, and a sticky "Upload and read" button. The line item, field layout, and error focus changes also apply to the add and edit service drawers, and field borders to every form
- [ ] 29. **UI bug fixes** - make the overdue and soon chips on home photos readable in dark mode; stop the Add receipt button covering home card text on phone; show "Edit" instead of "Set" on service cards whose last done comes from a record; mark home mileage as an estimate ("~") like the vehicle page; raise tap targets to 44px (small buttons, back and last done links, drawer close); bring muted and "soon" text up to 4.5:1 contrast
- [ ] 22. **Editable intervals** - change a service's miles and months interval per vehicle from its schedule card, with at least one of the two required; check the seeded intervals for both vehicles and the Odyssey Minder code meanings against the owner's manuals
- [ ] 23. **Minder codes show as due now** - a logged Minder code opens its services as "Due now" instead of "Overdue", since the car shows codes before the service is late; replaces the current overdue-immediately behavior, and the spec decides sort order, attention counts, and when (if ever) an open code becomes overdue
- [ ] 24. **Faster service entry** - suggest shops from past records, and add a "Mark done" button on each service card that opens the add-service form prefilled with that service, today's date, and the estimated mileage to confirm or correct; uses saved data only, with no Claude API calls
- [ ] 26. **Installable app** - web app manifest, home screen icons including the iPhone touch icon, and standalone display; online only
- [ ] 27. **Data export** - download service records with line items, odometer readings, Minder codes, and renewals as CSV and JSON, for backup or when selling a car
- [ ] 30. **UI polish** - home: shorter photos on phone so both cars fit better, vehicle names on one line, no schedule type label; vehicle page: due rows at the top link to their schedule cards, and Minder cards lead with the status and code instead of a large "0 days since code" (wording follows feature 23); receipts list: show shop, date, and total once read, and a count of receipts waiting for review on the Receipts link; service history: shorter header and stats on phone

### Milestone 4 - Code health

Behavior stays the same unless a review finds a bug. These can be pulled forward
with `/feature <number>`.

- [ ] 15. **Architecture review** - review the whole codebase (client, Worker, shared, schema) for module boundaries, logic in the wrong layer, oversized components and functions, inconsistent API and error handling patterns, and outdated docs; record prioritized findings and add any large refactors here as their own items
- [ ] 16. **DRY and dead code cleanup** - consolidate duplicated logic, validation, types, and UI patterns (forms, drawers, loading and error states, route handlers); split up `src/ServiceForm.tsx`; remove unused code, exports, files, and dependencies; also remove the unused bulk import leftovers: the `import` record source (`worker/db/schema.ts`, `shared/api.ts`), the "Imported" label (`src/HistoryRow.tsx`), and the `receipts.import_batch_id` column (needs a migration)
- [ ] 17. **Test suite cleanup** - fix or rewrite flaky tests (real time, shared state, order dependence), remove redundant and low-value ones, share fixtures and setup, and fill gaps on high-risk paths (data writes, deletes, uploads, due status); check stability with repeated and shuffled runs
- [ ] 18. **CI and lint guardrails** - run lint, tests, and build on every push and pull request; consider type-aware lint rules so the cleanup holds
- [ ] 19. **Open findings and dependency upkeep** - resolve or explicitly accept the open items in `blueprint/context/findings.md`, including F-03 (receipt delete reports an error after the receipt is already gone when the R2 delete fails), and update dependencies, including `npm audit` results
