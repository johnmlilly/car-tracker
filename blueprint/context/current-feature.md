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
