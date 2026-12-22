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
- [ ] 11. **Other maintenance tracking** - non-regular services with no interval (new tires, battery, brake pads and rotors, wiper blades, wheel alignment) become canonical services with receipt keywords; line items can map to them; each vehicle page shows an Other maintenance section with when each was last done (date, miles, time and miles since) and a link to that record; no due status or reminders
- [ ] 12. **Bulk import** - upload many past receipts and confirm them from a quick-review list; historical Minder codes record history only

### Milestone 3 - Reminders

- [ ] 13. **Email reminders** - Resend weekly digest (Monday 8am Eastern, only when needed), next-morning overdue alert, stale-odometer nudge

### Milestone 4 - Code health

Behavior stays the same unless a review finds a bug. These can be pulled forward
with `/feature <number>`.

- [ ] 14. **Architecture review** - review the whole codebase (client, Worker, shared, schema) for module boundaries, logic in the wrong layer, oversized components and functions, inconsistent API and error handling patterns, and outdated docs; record prioritized findings and add any large refactors here as their own items
- [ ] 15. **DRY and dead code cleanup** - consolidate duplicated logic, validation, types, and UI patterns (forms, drawers, loading and error states, route handlers); remove unused code, exports, files, and dependencies
- [ ] 16. **Test suite cleanup** - fix or rewrite flaky tests (real time, shared state, order dependence), remove redundant and low-value ones, share fixtures and setup, and fill gaps on high-risk paths (data writes, deletes, uploads, due status); check stability with repeated and shuffled runs
- [ ] 17. **CI and lint guardrails** - run lint, tests, and build on every push and pull request; consider type-aware lint rules so the cleanup holds
- [ ] 18. **Open findings and dependency upkeep** - resolve or explicitly accept the open items in `blueprint/context/findings.md`, and update dependencies, including `npm audit` results
