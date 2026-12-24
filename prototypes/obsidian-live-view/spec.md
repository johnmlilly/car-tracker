# Spec: Obsidian live view

**From build-plan:** feature 20, after feature 13
**Status:** reviewed, ready to build after feature 13
**Depends on:** feature 13 (renewals) merged, migrated, and deployed
**Chosen layouts:** A (`table`) on the dashboard and D (`car`) in each car's note
**Prototype:** `index.html` in this folder, static HTML and CSS (`#table`, `#car`, `#states`)

## Goal

See each car's mileage, what's due, renewals, and recent service inside an Obsidian note.
Capture, review, edits, and due calculations stay in car-tracker.

## In scope

- An Obsidian plugin that renders a `car-tracker` code block from the existing API.
- A saved copy for offline viewing, a Refresh action, and links into the app.
- Making Cloudflare service tokens read-only in the Worker.

## Out of scope

- Writing or syncing notes, or copying receipts into the vault.
- Editing or capturing from Obsidian.
- Adding or renewing a registration or inspection date, or opening its file, from
  Obsidian. The block links to the vehicle page instead.
- Publishing to the Obsidian community plugin list.

## Who owns what

| Data | Source of truth |
|---|---|
| Mileage, due status, service records, receipts | car-tracker |
| Registration and inspection dates | car-tracker |
| Free-form notes and plans | Vault |

The vault's own service records, mileage, due, and expiration tables will be removed. Order:

1. Add any vault record or expiration date missing from car-tracker.
2. Check both cars' mileage and due status in the app.
3. Replace the vault tables with the blocks.
4. Delete the old service record notes, after a vault backup.

## Block options

| Option | Values | Default |
|---|---|---|
| `view` | `table`, `car` | `table` |
| `vehicle` | part of a vehicle name, any case; must match exactly one | all vehicles; required for `car` |

An unknown option, or a name that matches no vehicle or several, shows a message
naming the problem.

## Data

No new endpoints. All calls are GET.

| Call | Used for |
|---|---|
| `/api/vehicles` | matching names, mileage, attention counts (services and renewals) |
| `/api/vehicles/:id` | every service with status, last done, and next due; `renewals` |
| `/api/vehicles/:id/service-records` | recent history (`car`) |

- Use `status` as the API returns it. Reuse `gridEntries` and `describeCountdown`
  from `shared/scheduleView.ts` for order and wording, so vault and app agree.
- `table` lists soon and overdue renewals under Needs attention, with a second table of
  every current date. `car` has a Renewals section.
- Show dates as the app does: `RENEWAL_LABELS` and `formatExpiration` (inspection is
  month and year). Move them from `src/format.ts` to `shared/format.ts` so both use them.
  A date that isn't set shows "Not set".
- Include `dueItems` (open Minder items with no schedule item); they are overdue.
- Fetch when a block renders and on Refresh; no background polling. Blocks rendered together share one request per URL.
- Save the last good response with its time in `app.saveLocalStorage`, which stays on
  the device and out of the vault.
- Render text with Obsidian's `createEl`, never `innerHTML`.

## Recent service and links

- `car` shows the 5 newest service records, then an "All service history" link.

| Link | Opens |
|---|---|
| Car name in `table` | that car's vault note, or its app page if no note is set |
| "Open in app" in `car` | `/vehicles/:id` |
| Recent service date | `/vehicles/:id/services?record=<record id>` |
| All service history | `/vehicles/:id/services` |
| Add receipt in app | `/receipts/new?vehicle=<id>` in `car`, `/receipts/new` in `table` |

Plugin settings have one optional note name per vehicle for the first link.

## States

"Offline" means this device couldn't reach the app on that request. It isn't a mode
anyone turns on, and the next successful request clears it.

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
- Keep the secret in Obsidian's `SecretStorage` (1.11.4 or later; owner has 1.16.2), not in plugin
  settings, so it isn't in `data.json`. Enter it once per device.
- Require an `https://` app URL.
- Service tokens expire. Note the expiry date when creating one; an expired token shows
  the rejected-token state.
- **Read-only check:** on `/api/*` requests other than GET and HEAD, the Worker decodes
  the `Cf-Access-Jwt-Assertion` payload and returns 403 if it has a `common_name`
  claim, which marks a service token. Access has already verified the token, and this
  check only ever denies, so the Worker doesn't verify the signature again.

## Files

- `shared/format.ts`, `src/format.ts`: shared renewal formatting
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
3. **Car view and states.** Done when both views and every state above work at phone
   width, in light and dark themes.
4. **Install notes.** Copy `main.js`, `manifest.json`, and `styles.css` to
   `<vault>/.obsidian/plugins/car-tracker/`, then enable the plugin on each device.

## Testing

- Unit (`npm test`): read-only check, options parser, vehicle matching, response
  classification (JSON, login page, error, offline).
- Manual: desktop and iPhone, online, airplane mode, and a wrong token.
