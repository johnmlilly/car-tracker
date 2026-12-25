# Fix: Show renewals and due services at the top of the vehicle page

**Type:** Fix
**Status:** verified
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


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1848,"specSha256":"d4a52f290f45159404c86d7f543089cf99c16a81cb96fe040a86250bc844a219","branch":"refs/heads/claude/elegant-goldberg-sbojsc","head":"c191b58253933b75fdf31f0ae88cb830ff7cc7bc","baseRef":"refs/heads/main","baseCommit":"b98dc2b50e8eb5e63aa19a761af4ed93b98c673c","sourceTree":"0292962803a99456df707fb4a3d1c47dabe24435","landing":"local-merge","absentOptional":[]} -->

## Try it now

1. Open a vehicle. Registration and Inspection show at the top, each with a date and time left.
2. Choose Registration. The Renew drawer opens; Cancel returns to the page.
3. Services that are due soon or overdue are listed below the dates, or "No services due soon".
