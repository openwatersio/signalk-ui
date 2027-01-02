# iOS parity

How the iOS app compares with the web UI at the commit in [upstream.lock.json](upstream.lock.json). Each row is **Done**, **Behind**, **Different on purpose** with the reason, or **Web only** with the reason. CI fails when a page has no row.

The rules behind the pages (units, colors, the data tree and notifications) are done, and checked by the cases in [contract](contract).

## Pages

| Address | Page | State |
| --- | --- | --- |
| `/` | Home | Behind. Shows the boat's numbers among its apps, as someone arranged them, with every built-in widget but a graph drawn as on the web and a switch that can be touched. A graph says that it isn't available here. Each dashboard is a place in the main menu, with its name and icon, and shows its own things in the order of its list, with an app shown on it as its icon. The widgets a template finds are missing, and nothing can be added, moved, named or removed. The core can work out a dashboard's places on the web's grid of 8 by 6, which Home doesn't use or draw yet, and its spacing isn't used, so a wide screen has the same list. No photo |
| `apps/:id` | An open web app | Behind. Apps open signed in, under a bar with Back, the app's name and a menu with the other places and Reload. One can save a file, be given one or a picture someone takes for it, and fill the screen. At Night only a video can, since the system draws a full screen without our colors. None can print |
| `data` | Data | Behind. One level at a time, with no search and no other vessels |
| `data/*` | A level, value or other vessel | Behind. Shows levels and values, without a value's limits, and can't change anything. Sources go by their raw names |
| `preferences` | Preferences | Behind. Only the background of Home is missing. The boat's page has the choice of units, with the boat's default, and Settings has the colors. A choice that isn't saved says why under it. Sound is different on purpose: the phone's own volume sets how loud an alert is, and a second volume could leave an alarm silent |
| `notifications` | Notifications | Behind. Silences, acknowledges and clears alarms and answers requests for access. Shows what Signal K itself needs. A notice about plugins opens the app's own page: the updates, or the plugin. The others open the web UI's page. A plugin's problem can be dismissed on a page of its own. Everything is one list without headings: the boat's, then access requests, then Signal K's own, with a restart that is waiting first of those. This device's own request for access comes after it, in a group of its own |
| `sign-in` | Signing in | Different on purpose. One page offers Request access, a password, or only looking where the boat allows it. Single sign-on ends in a browser the app can't read, so the app says it can't use it |

## Settings

| Address | Page | State |
| --- | --- | --- |
| `settings` | Settings | Behind. The boat, the list of boats, and appearance and alerts for this device. No search |
| `settings/photos` | The boat's photos | Behind |
| `settings/server` | The boat's page | Behind. Who is signed in, units, and an admin's list of settings. Users, Devices, Source priority, Units and Connections are the app's own pages. The app draws Boat, Data timeouts and Data logs itself, also on a boat without the web UI. The rest open in the web UI, already signed in. Signal K restarts from here, and its update is on the web UI's page |
| `settings/boat` | The boat | Done. Drawn from the same file as the web's page. A choice nobody made stays empty, where the web picks the first. The MMSI can be read and not changed: a new one makes the boat another one to the app, which then refuses it |
| `settings/background` | Home background | Behind. Opens in the web UI, and Home shows none in the app |
| `settings/antennas` | Antennas | Behind |
| `settings/users` | Users | Done |
| `settings/users/new` | A new user | Done. The form is a sheet with Cancel and Save, and a mistake shows under its field |
| `settings/users/:id` | One user | Done. The form is a sheet with Cancel and Save, which closes once it is saved, and Remove user is a button at the end of the sheet |
| `settings/devices` | Devices | Done |
| `settings/devices/:id` | One device | Done. The form is a sheet with Cancel and Save, which closes once it is saved, and Remove device is a button at the end of the sheet |
| `settings/security` | Security | Behind |
| `settings/network` | Network | Behind |
| `settings/features` | Features | Behind |
| `settings/server-log` | Server log | Behind |
| `settings/server-log/detail` | Debugging | Behind |
| `settings/data-logs` | Data logs | Done. The settings are drawn from the same file as the web's page, with the files under them. A file, or all of them in one, is saved through the system's own screen for where it goes. Download all is the first row of the files, since a list has no button in a section's header |
| `settings/backups` | Backups | Behind |
| `settings/priority` | Source priority | Done. The form is a sheet with Cancel and Save. A source is put in order by the handle at the end of its row, as on the web, and VoiceOver moves it with the handle’s own actions. Saving differs from the web on purpose: the priorities are read again right before they are saved, and a saved group nobody touched goes back as it was saved, so a source that turned up since isn’t put in its order |
| `settings/timeouts` | Timeouts | Done. Drawn from the same file as the web's page. The restart it waits for is on Notifications until this app restarts Signal K or is closed, also when Signal K restarted some other way |
| `settings/connections` | Connections | Done |
| `settings/connections/new` | A new connection | Behind. Opens in the web UI, already signed in |
| `settings/connections/:id` | One connection | Behind. Shows how it is doing and its devices, and enables, disables or removes it. Its settings open in the web UI |
| `settings/connections/:id/devices/:device` | A device on a connection | Done. What it sends is on a page of its own. A name given here doesn't show in Data yet |
| `settings/history` | History | Behind |
| `settings/units` | Units | Behind. The default and the presets, reached from Preferred units and from the boat's settings. A preset is imported from a file through the system's own screen |
| `settings/units/:id` | One set of units | Behind. An admin changes or deletes a preset in a sheet, and one of the server's own is saved as a new preset. Any preset is exported to a file |

## Plugins

Plugins is a place in the main menu for an admin, after Data. What the app has no page for yet opens in the web UI, already signed in.

| Address | Page | State |
| --- | --- | --- |
| `plugins` | Plugins | Different on purpose. The installed ones under the web's headings, with search, the filter, and what each row says about a plugin that is off, changing or has a problem. The filter is a button in the bar, and how many have an update is the first row, which leads to Updates and its Update all. Pulling the list down checks for updates, where the web has that in a menu. A boat without the internet isn't asked to, since Signal K would throw away the copy of the store it saved |
| `plugins/add` | Finding one | Done. The categories are rows, and each short list has the six the web shows in one column |
| `plugins/add/all` | All of them | Done |
| `plugins/add/category/:index` | A category | Done |
| `plugins/updates` | Updates | Different on purpose. The same list, Update all and a button for each. Pulling the list down checks for updates, and so does a button when there are none, where the web has a menu. An update that brings another plugin along asks first, and Update all asks once for all of them, where the web asks nothing. One whose update failed can be tried again |
| `plugins/:id` | One plugin | Behind. An installed plugin's page enables and disables it, says how it is doing and whether it keeps history, and has its settings: text, numbers, switches and choices, in groups, with the web's words for what is wrong. Saving the settings of one that was never set up enables it. Settings with a list, with limits the app doesn't check or with a `uiSchema` open in the web's form, and so does a plugin's own settings screen. A form doesn't close its groups when there are many, has no search, and doesn't show a group's description. Data opens in the web UI. The page of one that isn't installed has what About has, and installs it: the question about what comes along, what is happening where the button was, how it ended with what npm said, and the restart that finishes it. What npm said goes to the system's share sheet. A first start from the switch gets the defaults of its settings and an empty list for each list, where the app can check that those are enough, and otherwise asks for the settings first. Update is a button under the plugin's name. Versions is a row, and Uninstall a button at the end of the page, where the web has both in a menu. Uninstall asks in a sheet, with a switch for the plugin's settings and data. Website is on About |
| `plugins/:id/about` | About it | Behind. The author's description, the facts, the ways to Checks and What's new, and the plugins it requires and recommends. The README opens in the web UI from the description, and so does What's new. Screenshots are missing, and so is the web's line under the plugins it requires |
| `plugins/:id/versions` | Its versions | Different on purpose. The versions npm has, asked of npm as the web does, with the question before one is installed. The web's sentence that says which version is installed and that the newest is usually the one to use is left out, because the apps keep a line of help only for a permission or for why something can't be changed ([web patterns](../docs/native/web-patterns.md)), and the list marks the installed and the newest one |
| `plugins/:id/changes` | What changed | Web only. The author's notes are a document of their own, with headings, links and pictures, which the web draws. It opens in the web UI from About |
| `plugins/:id/checks` | Its checks | Different on purpose. The checks, the author's tests and the statistics. The web's sentences that explain what the registry is and how far to trust the numbers are left out, because the apps keep a line of help only for a permission or for why something can't be changed ([web patterns](../docs/native/web-patterns.md)) |
| `plugins/:id/log` | Its log | Different on purpose. The switch for the data log waits for the server's answer before it can be used, since the server can have data logs turned off. When the server refuses to send its log, the page shows the server's words |

## Behavior

| What | State |
| --- | --- |
| Light, Dark and Night, chosen for the device | Done |
| Automatic follows the device | Done |
| Automatic follows the boat | Done |
| A connection that comes back by itself, and says when it is gone | Done |
| Several boats, each with its own sign-in | Different on purpose. A browser has one boat at each address |
| A sign-in goes only to the addresses where someone signed in, and only once the boat there has been checked | Different on purpose. A browser sends it to whatever answers at the address |
| A demo boat to look at, saved on a new install and offered wherever a boat is added | Different on purpose. A browser is already at a boat |
| Finding boats on the network | Different on purpose. A browser can't look for them |
| Trying harder when nobody answers | Behind. It gets louder while the app is open. At its loudest it sounds once, and is meant to repeat |
| Alarms while the app is closed | Behind. They arrive for about half a minute after the app leaves the screen. More needs Local Push, which Apple has to allow |
| Signal K's own notices for admins: a plugin that fails, updates, and a restart that is waiting | Different on purpose. They are rows in Notifications and count on its badge. The restart is the first of them, where the web has a bar on every page. It waits for what Signal K says has changed and for settings saved in the app, so a setting changed in a browser asks for it only there. None pops up or reaches a locked phone |
| A mark in Data on a value with a notification, and on the levels that lead to it | Behind. Only the value's own page shows it |
| Pausing Data to read a value | Behind |
| Nothing bright at Night | Behind. The system draws the clock and battery in white, and an app can only hide them |
