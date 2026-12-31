# Car Tracker for Obsidian

Shows mileage, what's due, renewals, and recent service from car-tracker inside a note.
It only reads. Receipts, edits, and reviews stay in the app.

Needs Obsidian 1.11.4 or later.

## 1. Create a read-only token

Deploy the Worker first. It's what limits service tokens to reading.

In the Cloudflare dashboard, under Zero Trust, Access controls:

1. In **Service credentials**, **Service Tokens**, create a token. Copy the client ID and
   client secret. The secret is shown once.
2. Note the expiry date. When the token expires, the block says the token was rejected.
3. In **Applications**, open the application that already protects car-tracker and add a
   policy: action **Service Auth**, include **Service Token**, and pick this token. Leave
   your own login policy as it is, and don't create a second application.

## 2. Build and copy

```bash
npm install
npm run build:obsidian
```

Copy the three files in `obsidian-plugin/dist/` to
`<vault>/.obsidian/plugins/car-tracker/`:

- `main.js`
- `manifest.json`
- `styles.css`

`.obsidian` is a hidden folder. On an iPhone, the easiest way is to install on a computer
and let vault sync carry the folder over. With Obsidian Sync, turn on syncing for
community plugins on both devices.

## 3. Turn it on, on each device

1. In Settings, Community plugins, turn on **Car Tracker**.
2. In Settings, Car Tracker, enter the app URL, client ID, and client secret, then press
   **Test**.
3. Optional: name the note each car opens from the table.

The secret stays in Obsidian's secret storage on that device, so enter it once on each one.

## 4. Add blocks to notes

On a dashboard:

````markdown
```car-tracker
view: table
```
````

In a car's own note:

````markdown
```car-tracker
view: car
vehicle: Odyssey
```
````

| Option | Values | Default |
|---|---|---|
| `view` | `table`, `car` | `table` |
| `vehicle` | part of one vehicle's name | all vehicles; required for `car` |

## Offline

Each device keeps the last data it loaded and shows it with an "As of" time when
car-tracker can't be reached. Refresh tries again.

## Updating

Build again, replace the three files, and restart Obsidian.
