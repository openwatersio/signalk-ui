# Signal K UI plan

A replacement for the Signal K admin UI, starting with its weakest part: finding, installing and configuring add-ons. It installs as a plugin on a released Signal K server and runs beside the stock UI until people choose it.

Admins decide what gets installed on a boat, so the first release has to win them. Once they use it every day, it can become the place captain and crew run the boat, and a UI that add-ons build on.

This is a plan for a prototype. Where things live is in [structure.md](structure.md), and how it looks is in [look.md](look.md). If this plan disagrees with them, they win.

## Two needs come first

1. It doesn't hurt to look at.
2. I can find what I'm looking for.

## Stages

Nothing is released to npm until it covers most of the stock admin UI: the "must" rows of the [parity table](research/01-admin-ui.md#parity). Until then, testers install a [preview build](../README.md#previews-and-releases) or run it from the repository.

| Stage | Delivers | Done when |
| --- | --- | --- |
| **1. Add-ons** | What's installed, adding more, and their settings, in one place | Admins prefer it to the stock pages |
| **2. Full admin** | Data, Settings and Notifications | Testers go a month without opening `/admin/` |
| **3. The boat** | Home that people can customize, and places for add-ons to add to it | It can be the default Signal K UI |

Stages 2 and 3 are outlines. What testers say about each stage shapes the next.

## Where it stands

Add-ons and most of Settings are built. Data is in progress. Testers install a preview build or run it from the repository, against their own server.

### By area

| Area | Built | Still to do |
| --- | --- | --- |
| **Add-ons** | The installed list, each add-on's page with its settings, status, log and about, on and off, the catalog by category, install, update, uninstall, choosing a version, the install log, what an add-on needs, its release notes, the registry's checks and the author's test results, full-screen screenshots, and plugins' own settings screens in a frame | Plugins' settings screens that need React 16 link to the stock UI |
| **Settings** | Boat, GPS antennas, users, devices, access requests, security and the first admin, connections with their health and the devices behind them, naming those devices, source priority, data timeouts, network settings, server features, server update, logs with debug switches, data logs, the history provider, backups and restore | NMEA 2000 instances and conflicts, Bluetooth, single sign-on settings, developer tools, and a list of every alert under Settings > Data |
| **Data** | Browsing by path in columns, search and a source filter that narrow the tree, live values in the preferred units, sources for each value, timed-out values, a value's settings (names, units, gauge range, updates, timeout), alarm limits with how each one alerts, each person's choice of units with a default for the boat, and the data of other vessels and everything else on AIS | Changing the unit for one kind of value, custom units, seeing one path across every vessel, pausing the live values |
| **Notifications** | Notifications in the main menu for everyone, with what the boat's data raises, most urgent first, and acknowledge and silence shared by every device. Admins also get add-on updates, a Signal K update, access requests and a history add-on that isn't running. Values with a notification are marked in Data | Sound, a banner, and getting louder when nobody answers. See [notifications.md](notifications.md) |
| **Home** | The installed apps, which people can arrange, and a launcher that finds any of them | Custom screens, widgets and several pages |
| **Search** | Search within Data, within Settings down to single settings, and within Add-ons | Search across the whole app. See [structure.md](structure.md#search) |
| **Restart** | A restart notice in the title area, shared by every change that needs one and kept through a reload, and a Restart button for admins | The notice is kept in each browser, so another device doesn't see it. Nothing tests a full restart end to end |

### Data, in order

1. **Unit preferences:** the server's presets, a default for the boat and each user's own are built. Still to do: changing the unit for one kind of value, such as depth, and custom conversions.
2. **Across vessels:** one path from every vessel at once, such as everyone's speed, which the stock Data Browser shows as "ALL". Browsing one vessel at a time is built.
3. **Pause:** holding the live values still, as the stock Data Browser can.

The stock UI's other Data pages land elsewhere: NMEA Discovery and the BLE Manager in Settings > Connections, Metadata as a list of every alert in Settings > Data, and the Fiddler in Settings > Developer tools.

### Parity

The [parity table](research/01-admin-ui.md#parity), row by row. Nothing is released to npm until every "must" is done.

| Feature | Level | State |
| --- | --- | --- |
| Sign in, sign out, anonymous read-only | must | Done |
| Enable security, create first admin | must | Done |
| Users, devices, access requests | must | Done. Access requests also arrive in Notifications |
| Connections: list, add, edit, disable, delete | must | Done |
| Connection health and errors | must | Done, in the connection list |
| Store: search, install, update, remove | must | Done |
| Plugin configuration from JSON Schema | must | Done |
| Plugin-supplied configuration panels | must | Done for React 19. Older ones link to the stock UI |
| Opening all existing webapps | must | Done. Apps open inside this UI |
| Data Browser | must | Done by path, with search and a source filter, for the boat and for other vessels. One path across every vessel and pause are still to do |
| Restart and restart-required state | must | Done, with the limits under Restart above |
| Vessel identity and dimensions | must | Done |
| Units | must | Each value's unit, each person's preset and the boat's. Changing one kind of value and custom units are still to do |
| Priorities | must | Done |
| Logs with debug switches | must | Done |
| Notifications and alarms | must | Done: seeing and answering them. Sound and escalation are still to do |
| NMEA 2000 devices and instance conflicts | should | Not started |
| Metadata and zones | should | Done, as a value's settings and its alarm limits |
| Backup and restore | should | Done |
| Server update | should | Done |
| GNSS antenna positions | should | Done |
| BLE gateways and devices | should | Not started |
| Embedded webapps and addons | should | Not started |
| Webapp ordering | should | Done, on Home |
| OIDC | should | Signing in works. Its settings are in the stock UI |
| Default history provider | should | Done |
| Data log download | should | Done |
| Path Reference, OpenApi, AsyncApi, Documentation | should | Not started |

### Known limitations

- **Alert methods belong to a level, not a limit.** Signal K stores Sound and On screen for each level of a value. Two limits at the same level share them, and the limit's page says so.
- **A timeout from Signal K's schema shows as "A set time"**, because the UI can't tell it apart from one an admin set.
- **No warnings that data is old.** A value shows as timed out only when the server says so, using the timeout set for that path. A general rule for how old is too old needs a policy first, and Signal K is still discussing one.
- **Other vessels are read-only.** Signal K's settings, alarm limits and source priority are for your own boat's data.
- **The list of other vessels drops one an hour after it last arrived in the browser.** The server doesn't say when it lets go of a vessel, so one can stay listed a while after that, or go early on a server set to keep them longer. Opening Data again brings back what the server still has.
- **The server shows up as an add-on** in the installed list.
- **A user or connection named "new"** can't be opened, because `new` is the address for adding one.
- **The More menu's Restart** doesn't first check that the server can restart itself.
- **Units stick for other apps on older servers.** This UI's request for the boat's data sets off a server bug that pins display units in REST responses. Data takes units from the live connection, so it isn't affected. See [server-issues.md](server-issues.md#display-units-stick-in-the-rest-tree).
- **The boat's unit preset is saved as a whole file**, so two admins saving at the same moment can lose one change. See [server-issues.md](server-issues.md#the-boats-unit-preset-can-only-be-saved-as-a-whole-file).

## Stage 1: Add-ons

Today, installing, setting up and turning on one plugin takes about nine steps over three or four pages. Here it happens in one place, and each add-on has one page for its settings, status, updates and log.

### What it has to handle

| Case | Why it's hard |
| --- | --- |
| **Long settings** | One plugin has 241 fields. Errors have to show next to the field, and Save has to be easy to find |
| **Settings screens made by the add-on** | 44 packages have one, including App Dock, which comes with the server. Some only work with React 16, and those link to the stock UI |
| **Restarts** | The server only loads new add-ons when it starts. The restart has to be clear, shared between several installs, and bring you back to where you were |
| **Servers that can't restart themselves** | The server refuses when security is off, and some setups have nothing to start it again |
| **A big catalog** | About 760 packages. 319 have no display name, and only 96 have download numbers, so popularity can't drive the order |
| **No internet** | What's installed, and its settings, still work |

Existing add-ons work without their authors changing anything. Settings the form doesn't recognize are kept, not dropped.

### Steps

1. **Design the hard cases.** Clickable designs for the table above, for phone and tablet. No production code until these are agreed.
2. **Test against real add-ons.** Open and save the settings of the 100 most relevant ones unchanged, and compare the results. Try every custom settings screen. Try install and restart on a Raspberry Pi, in Docker, and on a server without security.
3. **Build what's installed:** the list, an add-on's page, its settings, and on/off.
4. **Build adding more:** the catalog, install, restart, update and uninstall.

Steps 1 and 2 can overlap, because what breaks in testing feeds the designs.

Stage 1 links to the stock UI for everything else.

## Stage 2: Full admin

Everything else in [structure.md](structure.md). The "must" rows of the [parity table](research/01-admin-ui.md#parity) come first, because people won't switch while they still need the stock UI for everyday jobs.

Notifications comes after those. The stock UI has nothing like it, so it's where this UI can show what it adds.

## Stage 3: The boat

Home starts as the app list and grows into something people can customize. Its milestones are in [home.md](home.md). KIP and Skip are a good guide to what people want: gauges, wind, batteries, tanks, switches, trends and night mode.

Add-ons can add to it. How they do that is open. Skip ([skip#744](https://github.com/halos-org/skip/issues/744)) and Plotter Extensions ([#2773](https://github.com/SignalK/signalk-server/pull/2773)) are working on related formats worth sharing.

## How it's built

- **An ordinary Signal K plugin.** The prototype needs no server changes.
- **[shadcn](https://ui.shadcn.com)**, which brings React and Tailwind. See [why](look.md#choosing-a-design-system).
- **Colors, corners, spacing and type are set in one place**, so light, dark and night work from the start and themes can come later.
- **Custom settings screens run in their own frame**, with React 19 and the Bootstrap styles they expect. Their styles then can't affect the rest of the UI. The frame separates styles and scripts, and is not a security boundary.
- **One module talks to the server.** The admin endpoints are undocumented and can change.

Devices, in priority order: tablet, phone, laptop, fixed helm display.

Current browsers only: Safari 16.4, Chrome 111 or Firefox 128 and later, which is what Tailwind 4 needs.

## Testing

- **Add-ons:** the settings and custom screens from step 2, on every change.
- **Full flow:** install, restart, set up, turn on, update and uninstall, against the current released server.
- **Accessibility:** readable contrast in every theme, and full keyboard use.
- **Speed:** on a Raspberry Pi with 30 or more add-ons, and on a real tablet and phone.

## Risks

| Risk | Response |
| --- | --- |
| The stock UI improves the same screens, since it's under active development | Share designs early, and offer useful parts upstream |
| Unusual settings don't work | Test real add-ons first, and link to the stock page for any that fail |
| A bug damages an add-on's settings | Compare before and after in tests, and keep a copy of the last settings |
| Two admin UIs confuse people | Link between them clearly, and store nothing in a new place |

## Server changes to propose later

Bugs found in the server, rather than features it lacks, are in [server-issues.md](server-issues.md).

1. Load new add-ons without a restart
2. A setting for which UI opens first
3. A smaller, faster catalog ([#3463](https://github.com/SignalK/signalk-server/issues/3463), [#3295](https://github.com/SignalK/signalk-server/issues/3295))
4. Connection types described as data, so a second UI doesn't have to copy the forms
5. Labels on every log line, so logs can be filtered by add-on or connection
6. Whether a restart is needed, kept by the server, so every browser and device sees the same notice. The UI keeps it in the browser until then
7. What notifications need: a created time, silence that ends, answers kept across a restart, history and more, listed in [notifications.md](notifications.md#what-needs-the-server)

## Open decisions

| Decision | Proposal |
| --- | --- |
| License | Apache-2.0, like the server |
| Name and address | Working name `signalk-ui`, served at `/ui` |
| When to tell the Signal K maintainers | With the designs from step 1, before building |

## Research

- [Stock admin UI](research/01-admin-ui.md): every page, its jobs and its problems
- [Signal K UI ecosystem](research/02-signalk-ui-ecosystem.md): KIP, Skip, Freeboard-SK, App Dock and the app store
- [Platform constraints](research/03-platform-constraints.md): what a plugin can do on today's server
- [Comparable platforms](research/04-comparable-platforms.md): Home Assistant and others
- [Marine displays](research/05-marine-displays.md): Zeus, Garmin, Raymarine, Victron and OpenBridge
- [Widgets](research/06-widgets.md): how KIP, Skip, Freeboard-SK, Home Assistant and the phone systems define widgets, and ways to make custom ones
- [Notifications](research/07-notifications.md): what Signal K and its apps do with notifications and alarms, and how ships, aircraft and hospitals handle them
