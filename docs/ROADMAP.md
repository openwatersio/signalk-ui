# Roadmap

One place for everyone aboard to run the boat: captain and crew see how it is doing and open their apps, and admins set it up and look after it. It installs as a plugin on a released Signal K server and runs beside the stock admin UI, whose features and ideas it builds on. Plugins can build on it in turn.

- [Philosophy](philosophy.md): Why it exists
- [Design guidelines](design/README.md): How it looks
- [Contributing](../CONTRIBUTING.md): How to build it
- [Structure](structure.md): Where things live

## Stages

Releases go to npm as the work lands, so people can use what is ready beside the stock admin UI. The first ones are alphas. Anything on `main` can be tried first as a [preview build](../CONTRIBUTING.md#previews).

| Stage | Delivers | Done when |
| --- | --- | --- |
| **1. Plugins** | What's installed, adding more, and their settings, in one place | Admins do everyday plugin work in it |
| **2. Full admin** | Data and Settings | Testers go a month without opening `/admin/` |
| **3. The boat** | Notifications, one place for everything on the boat that needs the crew's attention. Home that people can customize, and places for plugins to add to it | It can be the default Signal K UI |

Stage 3 is the destination. Stages 1 and 2 are how to get there: admins decide what a boat runs, so the UI has to do their everyday work first.

The stages overlap: the Notifications page and much of Home are built, and stage 2 isn't finished.

Stages 2 and 3 are outlines. What testers say about each stage shapes the next.

## Where it stands

- **Built:** Plugins, most of Settings, Data for one vessel at a time, the Notifications page, and Home with its apps, widgets and dashboards. Every "must" in the [parity table](#parity) is built, at least in part. What remains is parts of connections, source priority and security, custom units, one path across every vessel, and plugins' own settings screens made for React 16, which open in the stock UI.
- **Prototype:** the [iOS](../ios/parity.md) and [Android](../android/parity.md) apps, which do much less than the web UI.
- **Not there:** notifications while the web UI is closed, widgets made by people or plugins, which wait for the [widget format](specs/widgets.md), NMEA 2000 instances, Bluetooth, single sign-on settings, a page of how busy the server is and developer tools.

### By area

| Area | Built | Still to do |
| --- | --- | --- |
| **Plugins** | The installed list, each plugin's page with its settings, status, log and about, enabling and disabling, the catalog by category, install, update, uninstall, choosing a version, the install log, what a plugin needs, its release notes, the registry's checks and the author's test results, full-screen screenshots, and plugins' own settings screens in a frame | Plugins' settings screens that need React 16 link to the stock UI, and apps made to live inside it need to open without the rest of it around them |
| **Settings** | Boat, GPS antennas, users, devices, enabling and disabling security and the first admin, requests for an account, connections with their health and the devices behind them, those found on the network, access to another Signal K server, naming those devices, source priority, data timeouts, network settings, server features, server update, logs with debug switches, data logs, the history provider, backups and restore | The less common options of a connection, an order of sources for one value, removing a source that is gone, one page with the server's updates, clients and uptime beside each connection and plugin, NMEA 2000 instances and conflicts, Bluetooth, single sign-on settings, developer tools, and a list of every alert under Settings > Data |
| **Data** | Browsing by path in columns, search and a source filter that narrow the tree, live values in the preferred units, sources for each value, timed-out values, a value's settings (names, units, gauge range, updates, timeout), alarm limits with how each one alerts, each person's choice of units with a default for the boat, and presets that admins change, import, export and delete under Settings, the data of other vessels and everything else on AIS, and pausing the values | Custom units, seeing one path across every vessel |
| **Notifications** | Notifications in the main menu, with a count, for everyone. It lists what the boat's data raises, most urgent first, and answers shared by every device: silence, acknowledge and clear. Admins also get plugin updates, a Signal K update, access requests to approve or deny, a failing plugin, and a history plugin that isn't running. Values with a notification are marked in Data, and a bar over the page's own says what is wrong, or the whole screen when nobody answers. A toast tells admins what Signal K needs. Alarms sound, and build while nobody answers | Telling admins about setup that is waiting, such as an antenna without a position, sources nobody has put in order, or NMEA 2000 instance conflicts. See [what is built](features/notifications.md) and [the design](specs/notifications.md) |
| **Home** | The installed apps and widgets for the boat's data, which people arrange freely on the grid of several dashboards, and a launcher that finds any of them. Widgets for one value are a number, a level, a gauge and a switch, and those for a device are a battery, a tank, an engine, a solar charger, a charger and an alternator. An app can be shown on a dashboard beside its widgets. Beside Home, a boat starts with Underway, which has a chart, and dashboards for the electrics, tanks and engines the boat reports. A background, plain or a photo | A layout for each screen, graphs, a wind instrument, and widgets made by people and plugins |
| **The main menu** | The dashboards, Data, Plugins, Notifications and Settings, down the side or along the bottom, the dashboards arranged by dragging them in it, the side menu as icons with small names, and a bar over an open app | The phone apps show the dashboards in theirs, and change them there once someone has arranged any on the web. See [the order](#the-main-menu-in-order) and [the design](specs/navigation.md) |
| **Search** | Search within Data, within Settings down to single settings, and within Plugins | Search across the whole app. See [structure.md](structure.md#search) |
| **Restart** | A bar over every page with a Restart button for admins, shared by every change that needs one and kept through a reload | Settings that wait are kept in each browser, so another device doesn't see them |

### Data, in order

1. **Unit preferences:** the server's presets, a default for the boat, each user's own, and custom presets that change one kind of value, such as depth, are built. Still to do: custom units, with conversions of their own.
2. **Across vessels:** one path from every vessel at once, such as everyone's speed, which the stock Data Browser shows as "ALL". Browsing one vessel at a time is built.

The stock UI's other Data pages land elsewhere: NMEA Discovery and the BLE Manager in Settings > Connections, Metadata as a list of every alert in Settings > Data, and the Fiddler in Settings > Developer tools.

### The main menu, in order

The design is in [navigation.md](specs/navigation.md).

| Step | Delivers | Waits for |
| --- | --- | --- |
| **1. Web: Settings for everyone, built** | Settings with the boat's row and each person's own choices, Help and the standard admin UI in its More menu, the boat's page at `/settings/server`, and no Account | |
| **2. Web: the bar over an open app, built** | Back, the app's name and a menu with "Reload" and "Open in new tab" over an open app | |
| **3. Web: dashboards in the menu, built** | Each dashboard as a place, More on a phone, where Notifications keeps its tab, and adding, naming, ordering and removing them [while one is edited](specs/navigation.md#editing-the-dashboards). | Step 1, which makes room in a phone's bar |
| **4. Web: a narrow side menu, built** | [Icons with small names](specs/navigation.md#the-side-menu) on every screen wider than a phone | |
| **5. iOS and Android: Settings in place of Account, built** | The boat's row and page, Boats, and Appearance and Alerts under "This iPhone" or "This phone" | Step 1 |
| **6. iOS and Android: the bar over an open app, built** | Back, the app's name and a menu with the other places and "Reload", and one bar and one menu over a page of the web UI | Step 2 |
| **7. iOS and Android: dashboards in the menu, built** | Each dashboard as a place, in the system's bar on an iPad, in a rail on an Android tablet, and as step 8 says on a phone. | Step 3, and [dashboards in the apps](native/PLAN.md#stages) |
| **8. iOS and Android: the layout on a phone, built** | [The dashboard in the bottom row](specs/navigation.md#on-a-phone), between a menu and search, and the bell at the top | |
| **9. iOS and Android: editing dashboards, built** | Adding, naming, ordering and removing them [where they show](specs/navigation.md#editing-the-dashboards), once someone has arranged any | Step 8 |
| **10. iOS and Android: arranging dashboards** | Changing what is on a dashboard, starting one from a [template](specs/home.md#templates), and editing the ones a boat starts with | Step 9 |
| **11. Web: the layout on a phone** | The same layout in a browser on a phone | |

### Parity

The [parity table](research/signal-k/admin-ui.md#parity), row by row, with every "must" first. It covers what the stock admin UI does, so it leaves out new work such as Notifications.

| Feature | Level | State |
| --- | --- | --- |
| Sign in, sign out, anonymous read-only | must | Done, with requests for an account from the sign-in page |
| Enable security, create first admin | must | Done, with disabling it, and enabling it again with the same users and devices |
| Users, devices, access requests | must | Done. Access requests are answered in Notifications |
| Connections: list, add, edit, disable, delete | must | Done for every kind the stock UI adds. What Signal K finds on the network is offered when adding one, and a connection to another Signal K server can ask it for access. Still to do: options such as checksums and filters. Saved options that aren't shown are kept |
| Connection health and errors | must | Done, in the connection list. One page with the whole server, its connections and its plugins is still to do |
| Store: search, install, update, remove | must | Done |
| Plugin configuration from JSON Schema | must | Done |
| Plugin-supplied configuration panels | must | Done for React 19. Older ones link to the stock UI |
| Opening all existing webapps | must | Done. Apps open inside this UI |
| Data Browser | must | Done by path, with search and a source filter, for the boat and for other vessels, and [pause](features/data.md#pausing). One path across every vessel is still to do |
| Restart and restart-required state | must | Done, with the limits under Restart above |
| Vessel identity and dimensions | must | Done |
| Units | must | Each value's unit, each person's preset and the boat's, and custom presets with import, export and delete. Custom units are still to do |
| Priorities | must | Done for groups of sources and the delay before switching. Still to do: an order for one value, which only the stock UI can set, showing which source is in use, and removing one that is gone |
| Logs with debug switches | must | Done |
| NMEA 2000 devices and instance conflicts | should | Not started |
| Metadata and zones | should | Done, as a value's settings and its alarm limits |
| Backup and restore | should | Done |
| Server update | should | Done |
| GNSS antenna positions | should | Done |
| BLE gateways and devices | should | Not started |
| Embedded webapps and addons | should | Apps made to live inside the stock UI open with all of it around them. Opening them alone, and showing panels from plugins, are still to do |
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
- **The server shows up as a plugin** in the installed list.
- **A saved connection keeps the settings it was added with.** An NMEA 2000 connection saved without `useCanName` names its devices by their address on the bus, which can change, and a Yacht Devices one saved without `createDevice` can't send to the bus over TCP or USB. Removing it and adding it again fixes both. Its devices then get new names in Signal K, and the server moves saved names and source priorities from each address to whatever device has it by then, so they are worth checking afterward. See [server-issues.md](server-issues.md#a-connections-defaults-are-in-the-admin-ui).
- **A user or connection named "new"** can't be opened, because `new` is the address for adding one.
- **Restart Signal K in Settings** doesn't first check that anything on the boat starts Signal K again.
- **Units stick for other apps on older servers.** This UI's request for the boat's data sets off a server bug that pins display units in REST responses. Data takes units from the live connection, so it isn't affected. See [server-issues.md](server-issues.md#display-units-stick-in-the-rest-tree).
- **The boat's unit preset is saved as a whole file**, so two admins saving at the same moment can lose one change. Saving or deleting a preset saves that file again, so open pages get the new units. See [server-issues.md](server-issues.md#the-boats-unit-preset-can-only-be-saved-as-a-whole-file).
- **Only admins can change one kind of value**, in a preset everyone shares. See [server-issues.md](server-issues.md#only-admins-can-change-one-kind-of-value).

## Stage 1: Plugins

Finding, installing, setting up and enabling a plugin happens in one place, and each plugin has one page for its settings, status, updates and log.

### What it has to handle

| Case | Why it's hard |
| --- | --- |
| **Long settings** | One plugin has 241 fields. Errors have to show next to the field, and Save has to be easy to find |
| **Settings screens made by the plugin** | 44 packages have one, including App Dock, which comes with the server. Some only work with React 16, and those link to the stock UI |
| **Restarts** | The server only loads new plugins when it starts. The restart has to be clear, shared between several installs, and bring you back to where you were |
| **Servers that can't restart themselves** | The server refuses when security is disabled, and some setups have nothing to start it again |
| **A big catalog** | About 760 packages. 319 have no display name, and only 96 have download numbers, so popularity can't drive the order |
| **No internet** | What's installed, and its settings, still work |

Existing plugins work without their authors changing anything. Settings the form doesn't recognize are kept, not dropped.

### Still to test

Open and save the settings of the 100 most relevant plugins unchanged, and compare the results. Try every custom settings screen. Try install and restart on a Raspberry Pi, in Docker, and on a server without security.

## Stage 2: Full admin

Everything else in [structure.md](structure.md). The "must" rows of the [parity table](research/signal-k/admin-ui.md#parity) come first, so everyday jobs can be done in one place.

## Stage 3: The boat

This is new work, beyond what the stock admin UI does.

### Notifications

The goal is **one place for everything on the boat that needs the crew's attention**. The page is built: it lists what the boat's data, plugins and Signal K raise, and an answer on one device reaches them all. A bar over every page says what is wrong on the boat, and a toast what Signal K needs. See [how it works](features/notifications.md).

Every device with the UI open sounds, and tries harder the longer nobody answers, until it takes over the screen. Next is reaching people who aren't at a screen. The [design](specs/notifications.md#stages) has the stages.

### Home

People arrange apps and widgets on dashboards, some of which are made for them from what the boat reports. Next are widgets that people make themselves. The milestones are in [home.md](specs/home.md), and the order for widgets is in [widgets.md](specs/widgets.md#build-order). KIP and Skip are a good guide to what people want: gauges, wind, batteries, tanks, switches, trends and night mode.

Plugins are to add widgets to it, in the same format as ours. How they declare them is [open](specs/widgets.md#from-a-plugin).

## How it's built

- **An ordinary Signal K plugin.** It needs no server changes.
- **[shadcn](https://ui.shadcn.com)**, which brings React and Tailwind. See [why](design/look.md#choosing-a-design-system).
- **Colors, corners, spacing and type are set in one place**, so light, dark and night work from the start and themes can come later.
- **Custom settings screens run in their own frame**, with React 19 and the Bootstrap styles they expect. Their styles then can't affect the rest of the UI. The frame separates styles and scripts, and is not a security boundary.
- **One module talks to the server.** The admin endpoints are undocumented and can change.

Devices, in priority order: tablet, phone, laptop, fixed helm display.

Current browsers only: Safari 16.4, Chrome 111 or Firefox 128 and later, which is what Tailwind 4 needs.

## Testing

- **Plugins:** the settings and custom screens of real plugins, on every change.
- **Full flow:** install, restart, set up, enable, update and uninstall, against the current released server.
- **Accessibility:** readable contrast in every theme, and full keyboard use.
- **Speed:** on a Raspberry Pi with 30 or more plugins, and on a real tablet and phone.

## Risks

| Risk | Response |
| --- | --- |
| Work here overlaps with work on the stock UI, which is under active development | Share designs early, and offer useful parts upstream |
| Unusual settings don't work | Test real plugins first, and link to the stock page for any that fail |
| A bug damages a plugin's settings | Compare before and after in tests, and keep a copy of the last settings |
| Two admin UIs confuse people | Link between them clearly, and store nothing in a new place |

## Server changes to propose

None of these is needed to run this UI. What looks like a bug or a gap in what the server does today is in [server-issues.md](server-issues.md).

1. Load new plugins without a restart
2. A setting for which UI opens first
3. A smaller catalog ([#3295](https://github.com/SignalK/signalk-server/issues/3295))
4. Connection types described as data, so a second UI doesn't have to copy the forms
5. Labels on every log line, so logs can be filtered by plugin or connection
6. Whether a restart is needed, kept by the server, so every browser and device sees the same notice. The UI keeps it in the browser until then
7. What notifications need: a created time, silence that ends, answers kept across a restart, history and more, listed in [notifications.md](specs/notifications.md#what-needs-the-server)

## Open decisions

| Decision | Proposal |
| --- | --- |
| Name and address | Working name `signalk-ui`, served at `/ui` |

## Research

The research behind this is listed in the [docs index](README.md#research).
