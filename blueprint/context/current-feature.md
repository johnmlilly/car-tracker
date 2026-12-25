# Fix: Show renewals and due services at the top of the vehicle page

**Type:** Fix
**Status:** built, awaiting owner review
**Branch:** claude/elegant-goldberg-sbojsc
**Design reference:** `prototypes/vehicle-page.html`, option A (Strip), plus a ring around each
date's icon (owner request 2026-12-25)

## The problem

Registration and inspection sit below every schedule card, so on a phone they take a long
scroll to reach. The header shows only counts ("1 soon"), not which service is due.

## The fix

- Vehicle header: a strip with Registration and Inspection side by side, each with its date
  and time left. No cards or tinted backgrounds. Choosing one opens the existing Renew drawer.
- A ring around each icon fills as the last year before the expiration passes, like the
  schedule bars, in the status color. The text always says the same thing.
- Below the strip, services that are due soon or overdue: the three most urgent, then
  "+N more", which links to the schedule. No icons. One quiet line when nothing is due, and
  another when no service can be tracked yet.
- Remove the old Renewals section and the count chips from the vehicle page. Home keeps both
  its chips and its next expiration line.

Must not break: the Renew drawer (saving, dismissal lock, delete, focus return), the bottom
bar, and the schedule order. No API, database, or home page change.

## Build steps

1. [x] **Header strip.** Make the changes above, with tests for the ring fill and the due
   service rows. *Done when:* `npm test`, `npm run lint`, and `npm run build` pass, and the
   built app shows the strip at 320, 390, and 1280px in both themes.

## Verify

- Set, renew, and delete a date from the strip. The strip updates and focus returns to it.
- With several services due, three show with "+N more". With none, the quiet line shows.
- No sideways scroll at 320px.
