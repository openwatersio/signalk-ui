# Settings

Settings is in the menu for everyone. Its first page has the boat, with who is signed in, then what belongs to this person and this device: colors, the Home background, units and sound. Admins also have a search there.

With security enabled, units and the background each offer Default to whoever can choose, which is what an admin chose for the boat, and says what that is.

<img src="../screenshots/settings.png" alt="Settings, with a boat called Cerulean, then colors, the Home background, units and sound" width="800">

The "…" menu on every page of Settings has Help. For admins it also has [Restart Signal K](#restarting) and the standard admin UI.

## The boat

The boat's row opens its page, where people sign in and out. For admins it also has the boat's settings, where they set up the boat, the people and devices that use it, its data and the server. In the stock admin UI these are spread over the Data, Server and Security menus, which follow how the server is built. Here they are grouped by what someone wants to change.

<img src="../screenshots/settings-boat.png" alt="The page of a boat called Cerulean in dark colors, with who is signed in, then its settings in groups" width="800">

| Group | What's in it |
| --- | --- |
| **The boat** | Its name, MMSI, size and type, where each GPS antenna is, and the default Home background |
| **People and devices** | Users, the displays and apps that have access, and security |
| **Data** | Connections to instruments, which source to prefer, when old data is cleared, units, and which plugin keeps history |
| **Server** | Updates, network, the server log, data logs, backups and server features |
| **Plugins** | Each installed plugin, which opens [its own page](plugins.md#one-page-for-each-plugin) in Plugins |

The plugins are in name order, each with its icon and the same line and marks as on the Plugins page, such as Disabled. An app from the store that has no plugin of its own has nothing to set, and isn't listed. Restart Signal K is the last row of the page.

<img src="../screenshots/settings-plugins.png" alt="The end of the boat’s page, with the installed plugins listed under Server" width="800">

## Connections

A connection can be any kind that the standard admin UI has. NMEA 2000 comes through a gateway, a CAN bus or [canboat](https://github.com/canboat/canboat), NMEA 0183 and Signal K over a network or a serial port, and SeaTalk 1 through GPIO. A recorded file can be played back too. What canboat reads is a choice only when it is installed on Signal K's computer.

Add connection searches the network when it opens, and lists what it finds under Discovered connections. Choosing one fills in the form, which can be changed before it's added. Another Signal K server starts disabled, since on a shared network it can be someone else's boat. Signal K can find other Signal K servers, B&G, Simrad and Lowrance displays, the Digital Yacht WLN10, Yacht Devices gateways that send over UDP, and the Maretron IPG100. The list leaves when nothing is found.

<img src="../screenshots/discovered-connections.png" alt="Add connection, with a chart plotter and another Signal K server listed over the form" width="800">

### Another Signal K server

The page of a connection to another Signal K server over WebSocket shows its authentication token and what it is allowed to do there. Request access asks for a token. The page then says Waiting for approval until an admin of the other server answers, which can take a while: the request stays in this browser for whoever comes back to the page. Once it's approved, the token is saved, and a connection that is enabled starts again with it. Clearing the token stops using it.

<img src="../screenshots/remote-access.png" alt="A connection to another Signal K server, with its permission and token above its settings" width="800">

## Finding a setting

Search is at the top of both pages. It looks through every setting, including ones several pages down, and a result goes straight to it. Each result says which page it's on.

It finds the installed plugins and their settings too. A plugin's setting opens the plugin's page at that setting, and says which plugin it belongs to. A plugin is also found by the name Signal K and npm have for it. A setting that shows only when another is set a certain way is found while it shows. Two things about a plugin are found only by the plugin's name: a list that items are added to, such as the destinations of UDP NMEA0183 Sender, and anything on a settings screen that the plugin brings itself. When nothing matches, Search all plugins looks in the store.

<img src="../screenshots/settings-search.png" alt="Searching Settings for "https"" width="800">

## Saving

A switch or a choice saves at once. A form has a Save button once something in it has changed, and asks before someone leaves without saving. Saving with a mistake goes to the first setting that needs fixing, and opens the list item it's in if that was closed.

If someone's sign-in ends while they are changing a form, the sign-in page covers it, and what they entered is still there once they sign in again.

The Save button leaves once everything is saved. If something couldn't be saved, a short message says why. It shows over the page for a few seconds and can be closed. Several messages share one toast, which shows the most urgent first and says how many more there are.

## Disabling and enabling security

An admin disables security at the end of Security, which is on the boat's page in Settings, with their password. It is disabled when Signal K restarts, which the bar at the top offers. Until then the Security, Users and Devices pages say so and can't be changed, and it can't be undone.

While it is disabled, anyone on the boat's network can change anything, or [copy what it takes to sign in later](../server-issues.md#the-key-behind-every-sign-in-can-be-downloaded-with-security-disabled). The page is titled "Security is disabled". Signal K keeps the users and devices, and one of the earlier admins brings them all back with their username and password. **Start over with a new admin** begins without them, and nobody's earlier sign-in works any more. Either way, Signal K then has to be restarted by hand, since it doesn't restart itself with security disabled.

The button is left out for an admin who signs in through another site, because Signal K asks for a password that they don't have.

## Restarting

Some changes take effect only when Signal K restarts, such as network settings, security, a restored backup, or a plugin that was installed or updated. Admins then see a bar at the top of every page that names what is waiting, with a Restart button that asks first. One restart finishes them all. The bar can't be closed, and goes once Signal K has restarted.

- While a plugin is still being installed, updated or uninstalled, or waits its turn, there is no bar, since a restart would cut it off. The bar comes once all of them are over. Each plugin's own page shows how far it is.
- When more than four things wait, the bar names three and says how many more there are. The names take two lines at most, and long ones are cut short.
- With security disabled, Signal K refuses to restart itself. The bar has no button then, and asks for a restart by hand. Settings doesn't offer one either.
- Settings that wait are remembered in the browser that saved them, so an admin on another device doesn't see those in the bar.

For any other time, admins have Restart Signal K in the "…" menu on every page of Settings, and at the end of the boat's page, where searching Settings leads. It is disabled while anything is being installed, updated or uninstalled, once the server has said what is. If Signal K can't be reached or doesn't answer, a message says that it couldn't be restarted.

## What isn't in Settings

- **What belongs to one value**, such as its name and alarm limits, is on that value's page in [Data](data.md).
- **What belongs to a plugin** is on the plugin's page in [Plugins](plugins.md). Settings lists the plugins and finds their settings, and both lead there.
- **Requests for access** are answered in [Notifications](notifications.md).

## What still needs the stock admin UI

Bluetooth, NMEA 2000 instance conflicts, setting up single sign-on, and the developer tools. The [roadmap](../ROADMAP.md#parity) keeps the full list.
