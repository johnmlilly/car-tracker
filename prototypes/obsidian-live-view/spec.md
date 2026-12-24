# Spec: Obsidian live view

**Status:** draft, not in the build plan yet
**Prototype:** `index.html` in this folder, static HTML and CSS (`#table`, `#cards`, `#due`, `#car`, `#states`)

## Goal

See each car's mileage, what's due, and recent service inside an Obsidian note.
Capture, review, edits, and due calculations stay in car-tracker.

## In scope

- An Obsidian plugin that renders a `car-tracker` code block from the existing API.
- A saved copy for offline viewing, a Refresh action, and links into the app.
- Making Cloudflare service tokens read-only in the Worker.

## Out of scope

- Writing or syncing notes, or copying receipts into the vault.
- Editing or capturing from Obsidian.
- Registration, inspection, and emissions dates: the app has none until feature 13,
  so any vault table for them stays.
- Publishing to the Obsidian community plugin list.

## Who owns what

| Data | Source of truth |
|---|---|
| Mileage, due status, service records, receipts | car-tracker |
| Expiration dates | Vault, until feature 13 ships |
| Free-form notes and plans | Vault |

Before removing a mileage, due, or service-record table from the vault, check that
every record in it exists in car-tracker. Until then the two can disagree.

## Block options

| Option | Values | Default |
|---|---|---|
| `view` | `table`, `cards`, `due`, `car` | `table` |
| `vehicle` | part of a vehicle name, any case; must match exactly one | all vehicles; required for `car` |

Build only the views chosen from the prototype. An unknown option or a name that
matches no vehicle, or several, shows a message naming the problem.

## Data

No new endpoints. All calls are GET.

| Call | Used for |
|---|---|
| `/api/vehicles` | matching names, mileage, attention counts |
| `/api/vehicles/:id` | every service with status, last done, and next due |
| `/api/vehicles/:id/service-records` | last service and recent history (`cards`, `car`) |

- Use `status` as the API returns it. Reuse `gridEntries` and `describeCountdown`
  from `shared/scheduleView.ts` for order and wording, so vault and app agree.
- Include `dueItems` (open Minder items with no schedule item); they are overdue.
- Fetch when a block renders. Blocks rendered together share one request per URL.
- Save the last good response with its time in `app.saveLocalStorage`, which stays on
  the device and out of the vault.
- Render text with Obsidian's `createEl`, never `innerHTML`.

## States

| State | Shows |
|---|---|
| Loading | saved copy if there is one, else "Loading" |
| Online | data and "Updated just now" |
| Offline or server error | saved copy with "As of" date and time |
| Token rejected | message pointing to settings, plus the saved copy |
| Failed, nothing saved | message and Try again |

An Access rejection can arrive as a login page with status 200. Treat any response
that isn't JSON as a rejected token.

## Access and security

- Create a Cloudflare Access service token, and add a Service Auth policy for it to
  the app's Access application.
- The plugin sends `CF-Access-Client-Id` and `CF-Access-Client-Secret` with
  `requestUrl`, which isn't subject to browser CORS.
- Keep the secret in Obsidian's `SecretStorage` (1.11.4 or later), not in plugin
  settings, so it isn't in `data.json`. Enter it once per device.
- Require an `https://` app URL.
- **Read-only check:** on `/api/*` requests other than GET and HEAD, the Worker decodes
  the `Cf-Access-Jwt-Assertion` payload and returns 403 if it has a `common_name`
  claim, which marks a service token. Access has already verified the token, and this
  check only ever denies, so the Worker doesn't verify the signature again.

## Files

- `worker/readOnlyToken.ts` and its test; registered in `worker/index.ts`
- `obsidian-plugin/`: `manifest.json` (`isDesktopOnly: false`, `minAppVersion: 1.11.4`),
  `styles.css`, `src/` for the plugin, options parser, client, and views
- `obsidian-plugin/vite.config.ts`: CommonJS `main.js` with `obsidian` external
- `package.json`: `obsidian` as a dev dependency (types) and a `build:obsidian` script

## Build steps

1. **Read-only tokens.** Done when tests show a service token can GET but gets 403 on
   POST, PUT, and DELETE, and the owner's login and local dev still write.
2. **Connect.** Settings and one plain `table` view. Done when it shows live data in
   Obsidian on desktop and iPhone.
3. **Chosen views and states.** Done when each view and every state above works at phone
   width, in light and dark themes.
4. **Install notes.** Copy `main.js`, `manifest.json`, and `styles.css` to
   `<vault>/.obsidian/plugins/car-tracker/`, then enable the plugin on each device.

## Testing

- Unit (`npm test`): read-only check, options parser, vehicle matching, response
  classification (JSON, login page, error, offline).
- Manual: desktop and iPhone, online, airplane mode, and a wrong token.

## Open questions

1. Which views to build. Suggested: `table` on the dashboard and `car` in each car's note.
2. Whether existing vault service records are all in car-tracker.
