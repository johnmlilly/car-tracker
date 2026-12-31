# Feature: Obsidian live view

**From build-plan:** feature 31
**Build attempt:** 1
**Branch:** feature/obsidian-live-view
**Status:** verified

## Goal

See each car's mileage, what's due, renewals, and recent service inside an Obsidian
note. Capture, review, edits, and due calculations stay in car-tracker.

## Design reference

`prototypes/obsidian-live-view/index.html`: `#table`, `#car`, and `#states`. The
approved layouts are `table` for the dashboard and `car` for each car's note. Colors,
fonts, and borders come from the user's Obsidian theme.

## In scope

- An Obsidian plugin that renders a `car-tracker` code block from the existing API.
- A saved copy for offline viewing, a Refresh action, and links into the app.
- Making Cloudflare service tokens read-only in the Worker.

## Out of scope

- Writing or syncing notes, or copying receipts into the vault.
- Editing or capturing from Obsidian, including renewal dates and their files.
- Publishing to the Obsidian community plugin list.
- Background polling.
- Creating the Cloudflare service token or changing the Access policy (owner, by hand).

## Build loop

`workflow.stepReview` is `feature`: build all steps, then stop for one review.
`workflow.checkpointCommits` is `disabled`: no commits between steps; `/complete`
creates the feature commit. Run `npm test`, `npm run lint`, `npm run build`, and
`npm run build:obsidian` before the review.

## Build steps

- [x] **1. Make service tokens read-only.** Add the check ahead of every `/api` route.
  Done when: tests show a service token can GET but gets 403 on POST, PUT, and DELETE
  before any route runs, and requests with an owner token or no token still write.
- [x] **2. Read and load data.** Set up the plugin's build, typecheck, lint, and test
  wiring, then the options parser, response classification, saved copy, and loading.
  Done when: unit tests cover the tables below, with no Obsidian runtime needed.
- [x] **3. Settings and the `table` view.** Done when: the built `main.js` runs against
  the local Worker in a browser harness with a stubbed Obsidian API, and the table shows
  both cars at 390px with no sideways scroll.
- [x] **4. The `car` view and every state.** Done when: both views and every state below
  render at phone width in light and dark, with every link going where the table says.
- [x] **5. Install notes.** Done when: `obsidian-plugin/README.md` covers building,
  copying, the Cloudflare token and policy, settings, block options, and token expiry.

## Files / areas

- `worker/readOnlyToken.ts` and test; registered in `worker/index.ts`
- `obsidian-plugin/public/`: `manifest.json` (`isDesktopOnly: false`,
  `minAppVersion: 1.11.4`) and `styles.css`, copied into the build
- `obsidian-plugin/src/`: `options.ts`, `client.ts`, `load.ts`, `render.ts`, `block.ts`,
  `wording.ts`, `settings.ts`, `main.ts`, and tests for the pure ones
- `obsidian-plugin/vite.config.ts`: CommonJS `main.js`, `obsidian` external
- `package.json` (`obsidian@1.11.4` dev dependency for types, `build:obsidian`),
  `tsconfig.obsidian.json`, `vitest.config.ts`, `eslint.config.js`, `AGENTS.md` commands

## Data / contracts

### Block options

One `name: value` per line. Blank lines are ignored.

| Option | Values | Default |
|---|---|---|
| `view` | `table`, `car` | `table` |
| `vehicle` | part of a vehicle name, any case; must match exactly one | all vehicles; required for `car` |

An unknown option or value, a line without a colon, or a name that matches no vehicle or
several shows a message naming the problem.

### Requests

No new endpoints. GET only, when a block renders and on Refresh. Blocks rendered
together share one request per URL. A request with no answer in 20 seconds counts as offline.

| Call | Used for |
|---|---|
| `/api/vehicles` | matching names |
| `/api/vehicles/:id` | mileage, services, `dueItems`, renewals |
| `/api/vehicles/:id/service-records` | recent service (`car`) |

| Response | Result |
|---|---|
| 2xx with JSON | data, saved with the time |
| No answer | offline |
| 5xx, or any other status with JSON | server error |
| 401 or 403, or a body that isn't JSON | token rejected |

Order matters: check 5xx first, because Cloudflare error pages are HTML.

The last good response is saved per URL with `app.saveLocalStorage`, which stays on the
device and out of the vault.

### States

| State | Shows |
|---|---|
| Not set up | which setting is missing, and where to set it |
| Loading | saved copy if there is one, else "Loading" |
| Online | data and "Updated" with the time |
| Offline or server error | saved copy with "As of" date and time |
| Token rejected | message pointing to settings, plus the saved copy |
| Failed, nothing saved | message and Try again |
| Data the plugin can't show | message saying to update the plugin |

When one view needs several responses, any failure sets the state and the oldest saved
time is shown.

### Content

- Order and wording come from `gridEntries`, `dueServices`, `describeCountdown`,
  `barFraction`, `describeMileage`, `formatPoint`, `formatExpiration`, and
  `RENEWAL_LABELS`, so vault and app agree. Use `status` as the API returns it.
- `table`: car, miles, and what needs attention (services and renewals that are soon or
  overdue), then a table of every current renewal date.
- `car`: mileage and counts, every service with its bar, renewals, the 5 newest
  service records, then links.
- Status is color plus a text label. A date that isn't set shows "Not set".
- Build with `createEl` and text only, never `innerHTML`.

### Links

| Link | Opens |
|---|---|
| Car name in `table` | the car's vault note; its app page if no note is set or found |
| Open in app (`car`) | `/vehicles/:id` |
| Recent service date | `/vehicles/:id/services?record=<record id>` |
| All service history | `/vehicles/:id/services` |
| Add receipt in app | `/receipts/new?vehicle=<id>` in `car`, `/receipts/new` in `table` |

Opening a note that doesn't exist would make Obsidian create it, so check first.

### Settings

`data.json` holds the app URL (must be `https://`; only its origin is used), the token's
client ID, and one optional note name per vehicle. The client secret goes in Obsidian's
`SecretStorage` under `car-tracker-client-secret`, entered once per device. It is never
written to `data.json`, saved copies, or messages.

### Read-only check

On `/api/*` requests other than GET and HEAD, decode the `Cf-Access-Jwt-Assertion`
payload. Return 403 `{ error: { message } }` if it has a `common_name` claim, which marks
a service token, or if the header is present but can't be decoded. No header passes, so
local dev works. Access already verified the token and this check only ever denies, so the
signature isn't verified again.

## Testing

- Unit (`npm test`): read-only check, options parser, vehicle matching, app URL, response
  classification, shared requests, timeout, saved copies, and combining several responses.
- Browser: the built plugin with a stubbed Obsidian API against the local Worker.
- Owner, after merge: real Obsidian on desktop and iPhone, online, airplane mode, and a
  wrong token. This can't be run from the build environment.

## Notes for the AI

- The repo is public. Use sample data only.
- PR #9 moves the renewal formatters to `shared/format.ts`. Import them from
  `src/format.ts`, which exports them before and after that change.
- Obsidian on iOS can run on an older system WebView. Avoid recent CSS and JS features.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":7489,"specSha256":"7642920f61ed918b4707dee3752f81c76852126ffcf845da421e9caa12313e2b","branch":"refs/heads/feature/obsidian-live-view","head":"cdbbfe49b6c5ecbb2dde88162bb397a9655b2869","baseRef":"refs/heads/main","baseCommit":"47a5e3a8901103e3f02afda6686fd2c5a43cf80e","sourceTree":"58691f2b9c99b4f095b2ed2fec033d76a2b7f9ea","landing":"pull-request","absentOptional":[]} -->

## Independent review

**Status:** passed
**Target commit:** cdbbfe49b6c5ecbb2dde88162bb397a9655b2869
**Base commit:** 47a5e3a8901103e3f02afda6686fd2c5a43cf80e
**Base ref:** origin/main
**Spec hash:** 7642920f61ed918b4707dee3752f81c76852126ffcf845da421e9caa12313e2b
**Prepared by:** claude
**Builder model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested reviewer:** claude
**Requested model:** not recorded (session policy keeps model identifiers out of the repository)
**Requested execution:** automatic
**Requested at:** 2026-12-28T14:50:07Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** not recorded (session policy keeps model identifiers out of the repository)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-28T14:52:46Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `47a5e3a8901103e3f02afda6686fd2c5a43cf80e..cdbbfe49b6c5ecbb2dde88162bb397a9655b2869` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `npm test`: pass (35 files, 606 tests)
- `npm run lint`: pass
- `npm run build`: pass
- `npm run build:obsidian`: pass

### Evidence

- Target, base, base ref, and spec hash matched the request, and only the evidence files differ from the target.
- Read every changed source, test, config, and doc file, plus the shared code and Worker routes they use.
- Every write route sits behind the read-only check, and no GET route writes to D1 or R2.
- Ran the built plugin in headless Chrome at 300px wide with a stubbed Obsidian API and sample data: both views, offline, rejected token, nothing saved, unreadable data, not set up, and a bad option. No sideways scroll, links matched the spec, and HTML in a service description stayed text.
- The built plugin has no `innerHTML`, a targeted search found no recent JavaScript methods that older iOS lacks, and it imports only `obsidian`.

### Findings

- F-26 (P3, open)
- F-27 (P3, open)
- F-12 (P3) re-examined, still open

### Remaining risk

- Real Obsidian was not available on desktop or iPhone, so secret storage, saved data, note links, and theme styling were checked only against type definitions or a stub.
- No real Cloudflare Access token was available. That Access sends `common_name` for service tokens and only for them, and how a bad token is answered, still needs a live check: a write with the service token should return 403, and the owner should still be able to save.
- The browser run used made-up API responses, not the local Worker, and light theme only.
- No dependency vulnerability scan was run, because no such command is declared.
- The reviewer model is recorded with the request's text and not as an exact identifier.

## Try it now

Run or do:

Run `npm run db:migrate:local`, then `npm run dev`. In another terminal, try a delete the way
a service token would, against a record that doesn't exist:

```bash
curl -X DELETE http://localhost:5173/api/service-records/0 \
  -H "Cf-Access-Jwt-Assertion: x.eyJjb21tb25fbmFtZSI6IngifQ.x"
```

Expected:

`{"error":{"message":"This token can only read"}}` with status 403.

This proves:

A service token can't change or delete anything.
