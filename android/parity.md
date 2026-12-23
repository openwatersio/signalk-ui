# Android parity

How the Android app compares with the web UI at the commit in [upstream.lock.json](upstream.lock.json). Each row is **Done**, **Behind**, **Different on purpose** with the reason, or **Web only** with the reason. CI fails when a page has no row.

The rules behind the pages (units, colors, the data tree and notifications) are done, and checked by the cases in [contract](contract).

## Pages

| Address | Page | State |
| --- | --- | --- |
| `/` | Home | Behind |
| `apps/:id` | An open web app | Behind |
| `data` | Data | Behind |
| `data/*` | A level, value or other vessel | Behind |
| `preferences` | Preferences | Behind |
| `notifications` | Notifications | Behind |
| `sign-in` | Signing in | Behind |

## Settings

| Address | Page | State |
| --- | --- | --- |
| `settings` | Settings | Behind |
| `settings/boat` | The boat | Behind |
| `settings/antennas` | Antennas | Behind |
| `settings/users` | Users | Behind |
| `settings/users/new` | A new user | Behind |
| `settings/users/:id` | One user | Behind |
| `settings/devices` | Devices | Behind |
| `settings/devices/:id` | One device | Behind |
| `settings/access-requests` | Requests for access | Behind |
| `settings/security` | Security | Behind |
| `settings/network` | Network | Behind |
| `settings/features` | Features | Behind |
| `settings/server-log` | Server log | Behind |
| `settings/server-log/detail` | Debugging | Behind |
| `settings/data-logs` | Data logs | Behind |
| `settings/backups` | Backups | Behind |
| `settings/priority` | Source priority | Behind |
| `settings/timeouts` | Timeouts | Behind |
| `settings/connections` | Connections | Behind |
| `settings/connections/new` | A new connection | Behind |
| `settings/connections/:id` | One connection | Behind |
| `settings/connections/:id/devices/:device` | A device on a connection | Behind |
| `settings/history` | History | Behind |

## Add-ons

Built last, after the web's own redesign.

| Address | Page | State |
| --- | --- | --- |
| `addons` | Add-ons | Behind |
| `addons/add` | Finding one | Behind |
| `addons/add/all` | All of them | Behind |
| `addons/add/category/:index` | A category | Behind |
| `addons/updates` | Updates | Behind |
| `addons/:id` | One add-on | Behind |
| `addons/:id/about` | About it | Behind |
| `addons/:id/versions` | Its versions | Behind |
| `addons/:id/changes` | What changed | Behind |
| `addons/:id/checks` | Its checks | Behind |
| `addons/:id/log` | Its log | Behind |

## Behavior

| What | State |
| --- | --- |
| Light, Dark and Night, chosen for the device | Done |
| Automatic follows the device | Done |
| Automatic follows the boat | Behind. The rule is done, and needs a connection |
| Nothing bright at Night | Behind. The system draws the clock and battery in white, and an app can only hide them |
