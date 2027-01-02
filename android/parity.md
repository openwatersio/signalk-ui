# Android parity

How the Android app compares with the web UI at the commit in [upstream.lock.json](upstream.lock.json). Each row is **Done**, **Behind**, **Different on purpose** with the reason, or **Web only** with the reason. CI fails when a page has no row.

The rules behind the pages (units, colors, the data tree and notifications) are done, and checked by the cases in [contract](contract).

## Pages

| Address | Page | State |
| --- | --- | --- |
| `/` | Home | Behind. Shows the boat's numbers among its apps, as someone arranged them, and draws every built-in widget as the web does, with a switch that can be touched. A graph draws the past from the server's history and what this device has seen. Each dashboard is a place in the main menu, with its name and icon, and shows its own things in the order of its list, with an app shown on it as its icon. The widgets a template finds are missing, and nothing can be added, moved, named or removed. The core can work out a dashboard's places on the web's grid of 8 by 6, which Home doesn't use or draw yet, and its spacing isn't used, so a wide screen has the same list. No photo |
| `dashboard/:name` | One of the other dashboards | Behind in what Home is. Each is a place in the main menu, and none has an address to open it by |
| `apps/:id` | An open web app | Behind. Apps open signed in, under a bar with Back, the app's name and a menu with the other places and Reload. An alarm on any boat shows in a bar above. One can save a file, be given one or a picture someone takes for it, and fill the screen with a video or anything else. None can have the device's location or print |
| `data` | Data | Behind. One level at a time, with no search and no other vessels |
| `data/*` | A level, value or other vessel | Behind. Shows levels and values, without a value's limits, and can't change anything. Sources go by their raw names |
| `preferences` | Preferences | Behind. Only the background of Home is missing. The boat's page has the choice of units, with the boat's default, and Settings has the colors. A choice that isn't saved says why under it. Sound is different on purpose: the phone's own volume sets how loud an alert is, and a second volume could leave an alarm silent |
| `notifications` | Notifications | Behind. Silences, acknowledges and clears alarms and answers requests for access. Shows what Signal K itself needs, and opens the web UI's page for it, or the app's Updates page for updates. A plugin's problem can be dismissed on a page of its own. Everything is one list without headings: the boat's, then access requests, then Signal K's own, with a restart that is waiting first of those. This device's own request for access comes after it, in a group of its own |
| `sign-in` | Signing in | Different on purpose. One page offers Request access, a password, or only looking where the boat allows it. Single sign-on needs a browser the server can send back from, so the app says it can't use it |

## Settings

| Address | Page | State |
| --- | --- | --- |
| `settings` | Settings | Behind. The boat, the list of boats, and appearance and alerts for this device. No search |
| `settings/photos` | The boat's photos | Behind |
| `settings/server` | The boat's page | Behind. Who is signed in, units, and an admin's list of settings. Users, Devices, Source priority, Units and Connections are the app's own pages. The app draws Boat, GPS antennas and Data timeouts itself. A boat without the web UI has all of these in one list, and the standard admin UI for the rest, which elsewhere open in the web UI, already signed in. When the boat doesn't answer whether it has the web UI, only the app's own pages are listed. Signal K restarts from here, and its update is on the web UI's page. The installed plugins are listed last, each by its name only. The web also shows an icon and its marks. A plugin's row opens the app's own page of that plugin, or the web UI's after a change that failed |
| `settings/boat` | The boat | Done. Drawn from the same file as the web's page. A choice nobody made stays empty, where the web picks the first. The MMSI can be read and not changed: a new one makes the boat another one to the app, which then refuses it |
| `settings/background` | Background | Behind. Opens in the web UI, and Home shows none in the app |
| `settings/antennas` | Antennas | Done. Drawn from the same file as the web's page. Each antenna is a row that opens a page of its own with a button to remove it, where the web's opens in place, and its drag handle moves it. "Add" makes another and opens it. An antenna without a source is numbered, whatever its side |
| `settings/users` | Users | Done |
| `settings/users/new` | A new user | Done. The form is a full screen with Close and Save, and a mistake shows under its field |
| `settings/users/:id` | One user | Done. The form is a full screen with Close and Save, which closes once it is saved, and Remove user is the bar’s menu |
| `settings/devices` | Devices | Done |
| `settings/devices/:id` | One device | Done. The form is a full screen with Close and Save, which closes once it is saved, and Remove device is the bar’s menu |
| `settings/security` | Security | Behind |
| `settings/network` | Network | Behind |
| `settings/features` | Features | Behind |
| `settings/server-log` | Server log | Behind |
| `settings/server-log/detail` | Debugging | Behind |
| `settings/data-logs` | Data logs | Behind |
| `settings/backups` | Backups | Behind |
| `settings/priority` | Source priority | Done. The form is a full screen with Close and Save. A source is put in order by the handle at the end of its row, as on the web, and TalkBack moves it with the row’s Move up and Move down actions. Saving differs from the web on purpose: the priorities are read again right before they are saved, and a saved group nobody touched goes back as it was saved, so a source that turned up since isn’t put in its order |
| `settings/timeouts` | Timeouts | Done. Drawn from the same file as the web's page. The restart it waits for is on Notifications until this app restarts Signal K or is closed, also when Signal K restarted some other way |
| `settings/connections` | Connections | Done |
| `settings/connections/new` | A new connection | Done. What was found opens the filled form as a page of its own, and Back leads to the empty one. A new connection to another Signal K server has "Authentication token" in its form, where the web shows it once there is a token. |
| `settings/connections/:id` | One connection | Behind. Shows how it is doing and its devices, and enables, disables or removes it. Its settings are the app's own form, with the other server's authentication token in it. Asking another Signal K server for access opens in the web UI, from a row that shows while the connection has no token. The app doesn't say which permission a token has, or that the other server refuses it |
| `settings/connections/:id/devices/:device` | A device on a connection | Done. What it sends is on a page of its own. A name given here doesn't show in Data yet |
| `settings/history` | History | Behind |
| `settings/units` | Units | Behind. The default and the presets, reached from Preferred units and from the boat's settings. A preset is imported from a file through the system's own screen |
| `settings/units/:id` | One set of units | Behind. An admin changes or deletes a preset in a full screen, and one of the server's own is saved as a new preset. Any preset is exported to a file. The page shows the preset as it was when it opened, and a save asks the boat first whether it is still there and its name still free |

## Plugins

Built last, after the web's own redesign.

| Address | Page | State |
| --- | --- | --- |
| `plugins` | Plugins | Behind. An admin has Plugins in the main menu. The list is the web's: what is new, what needs setup and what is installed, each saying how it is doing, with the search, the filter and Check for updates, which pulling the list down does too, without saying that the server has no internet. One whose change failed opens the web UI's page, which has the log of it. A logo that isn't on the boat shows as its category's icon. The updates button opens the app's Updates page |
| `plugins/add` | Finding one | Done. The categories are a list with their icons, where the web has a grid of tiles |
| `plugins/add/all` | All of them | Done. The store's offer is read again when a page of it opens and it is ten minutes old, or older than the last Check for updates |
| `plugins/add/category/:index` | A category | Done |
| `plugins/updates` | Updates | Done. "Update all" is the page's floating button. An update asks the store again for the version to go to. One update asks first when the new version brings plugins the boat doesn't have, which the web doesn't, and "Update all" doesn't ask. One that failed is offered again at the version that failed while the server has no internet, which the web doesn't offer. The list has no heading when one failed and nothing is left to update, where the web's says "Updated" |
| `plugins/:id` | One plugin | Behind. The switch, the status with the last problem, and what a change or a missing server feature needs are the app's. A plugin with settings nobody filled in starts with its defaults when they are enough, and says to fill in the settings when the app can't tell. Its settings are a full screen with Close and Save, drawn from the plugin's schema when that has only text, numbers, switches, choices, groups of them, and lists of text, numbers, choices or groups, and no search. A list has a row for each item, which is dragged by its handle to another place, and a row that adds one. An item that is one setting is changed and removed in its row, and one that is a group of settings opens a page of its own, which the web opens in place. An item that has only a choice to go by is numbered, where the web calls it by the choice. A plugin with its own settings screen, a list inside an item, a list of switches, a list that says how many items it may hold, or any other rule opens the web UI's page. Saving closes the form, and puts only what was changed in it onto what the server has when it saves. A list that was changed here is saved as it is here, whatever someone else did to it meanwhile. Signal K takes whole settings, so a save from elsewhere in that same moment can still be lost. Log and About are the app's pages. Data opens the web UI's page. One the boat doesn't have has Install, which asks first when other plugins come along, and once it is installed the restart that finishes it. No History, and no Update, Website or Uninstall |
| `plugins/:id/about` | About it | Done. The pictures the boat itself serves, which it does for a plugin whose installed version is the store's newest, its author's line about it, the details, Checks, and the plugins it requires and recommends are the app's. What its author wrote at length opens the web UI's page from that line, and so does What's new. A detail is its name with what it says beside it, and Package and Website open in the browser. No pictures from elsewhere on the internet: the app asks only the boat for pictures. A plugin the store doesn't list, or hasn't answered about yet, has only what the boat says of it |
| `plugins/:id/versions` | Its versions | Done. It is in the menu on the plugin's page, for a plugin the store lists, the server doesn't hold back and nothing is changing. The line about which version is installed is under the list, and names a version that waits for a restart |
| `plugins/:id/changes` | What changed | Web view. Release notes are the author's own page of text |
| `plugins/:id/checks` | Its checks | Done. It is a row of About. The run and the code the tests ran against are rows that open in the browser |
| `plugins/:id/log` | Its log | Done. The newest line is first, and someone reading further down keeps their place. The web follows the end of a box that scrolls. A WebAssembly plugin has no data-log switch, since Signal K keeps none for it |

## Behavior

| What | State |
| --- | --- |
| Light, Dark and Night, chosen for the device | Done |
| Automatic follows the device | Done |
| Automatic follows the boat | Done |
| A connection that comes back by itself, and says when it is gone | Done |
| Each address has a sign-in of its own, used only once the boat there has been checked | Different on purpose. A browser sends it to whatever answers at the address |
| A certificate other than the remembered one ends the sign-in at its address | Different on purpose. A browser keeps its sign-in |
| Signing out clears what the boat's web apps saved | Different on purpose. A browser keeps it. A sign-in that the server refuses clears only what was fetched with it |
| Several boats, each with its own sign-in | Different on purpose. A browser has one boat at each address |
| Reaching a boat over Wi-Fi without internet | Different on purpose. Android sends a browser over mobile data there. The app stays on the Wi-Fi, unless a VPN is on |
| A demo boat to look at, saved on a new install and offered wherever a boat is added | Different on purpose. A browser is already at a boat |
| Finding boats on the network | Different on purpose. A browser can't look for them |
| Alarms while the app is closed | Different on purpose. A web page can't stay connected with the screen locked. The app can, when someone turns it on. The most urgent keeps the sound. One that nobody answers gets louder. One stopped on the phone stays stopped there until its priority rises |
| Signal K's own notices for admins: a plugin that fails, updates, and a restart that is waiting | Different on purpose. They are rows in Notifications and count on its badge. The restart is the first of them, where the web has a bar on every page. It waits for what Signal K says has changed and for settings saved in the app, so a setting changed in a browser asks for it only there. None pops up or reaches a locked phone |
| A mark in Data on a value with a notification, and on the levels that lead to it | Behind. Only the page it's about shows it |
| Pausing Data to read a value | Behind |
| Nothing bright at Night | Behind. The system draws the clock and battery in white, and an app can only hide them |
