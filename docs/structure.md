# Where things live

This is how the UI is organized. Developer tools, the search for the whole app and a list of every alert are not built yet. The [roadmap](ROADMAP.md) has what remains.

## Goal

Two needs come first:

1. **It's a pleasure to look at.**
2. **I can find what I'm looking for.**

This document covers the second: what the sections are, what they're called, and where each thing goes. The first is in [how it looks](design/look.md).

## Outline

**Main menu**

- **Home**: the landing page for everyday users, and the dashboard everyone starts with. The other dashboards are places beside it
- **Data**: the home for the boat's data
  - Browse by path, in columns that drill down
  - Search and a source filter, which both narrow the same tree
- **Plugins** (admins): what's installed, and a place to add more
- **Settings**
  - **The boat's page**: who is signed in, with sign in and sign out. For admins, also the boat's settings, then the installed plugins, and restart at the end:
    - **Boat**: name, MMSI, dimensions, ship type, sensor offsets
    - **Background**: the default
    - **Connections**: each connection and its health, the devices behind it, and later NMEA 2000 instances and Bluetooth
    - **Data**: alerts, priority and whether instruments can set the course, data timeouts and when other boats are forgotten, which plugin answers questions about the past, and units: the default preset and the presets themselves
    - **Users**
    - **Devices**: the tablets, displays and apps that sign in
    - **Security**: enabling and disabling security, public viewing, who can request access, and single sign-on under "Advanced"
    - **Server**: a section on the boat's page itself, with the version and its update, then network, the server log, data logs, backups and server features
    - **Developer tools**: Fiddler, Path Reference, OpenApi, AsyncApi
    - **Plugins**: the installed ones. Each opens its page in Plugins
  - **On the first page itself**, for everyone: colors, the background, units and sound
  - **In the More menu of every page**: Help, for everyone, and Restart Signal K and the standard admin UI, for admins

**On every page**

- **Notifications**: in the main menu, or a bell at the top on a phone, with a count of what is waiting. It is one place for everything on the boat that needs the crew's attention
- **Search**: one search for the whole app. See [Search](#search)

The main menu runs down the left on a tablet or laptop. It holds the dashboards, Home first, then Data, Plugins, Notifications and Settings. A phone has a row along the bottom, with a menu of Data, Plugins and Settings, the dashboard that shows, and search. Its Notifications is a bell in the top right corner of every page. [The main menu's spec](specs/navigation.md) has the details, for the phone apps too.

The bar at the top of each page holds Back, the page's actions, and a More menu when the page has less common actions. Back returns to the page before. On a page opened from a link it goes up to the page above, and in Data it always goes up a level.

Plugins and the boat's settings are for admins only. Everyone has Home, Data, Notifications and Settings.

## Home

For now it could be the app list. Eventually it should be customizable. If it doesn't show every app, there has to be a way to get to the full list. How is open; maybe something like the Apps launcher on a Mac. The plan for it is in [home.md](specs/home.md).

## Data

A richer interface to the boat's data. Normal users can browse it when they're looking for something specific. Admins can also change settings.

**A piece of data** opens into a richer view of it. Admins can set its metadata, alerts and source priority there. Any sensor offsets that affect it are visible, with a context menu link for admins to edit them in Settings. The raw JSON is available but isn't the default.

**Other vessels** are a list at the end of Data's first level: other boats, navigation aids, aircraft and anything else on AIS, nearest first. Each opens into its own data, which you browse like the boat's own but can't change. The page names whose data it is.

**Search and the source filter** narrow the tree instead of opening a separate view. Search for depth and only the levels with something about depth are left. Pick a source and the tree shows only what it reports. The filter lists the connections first, with every other source (plugins, apps and Signal K's own data) behind one row. A connection or plugin with several devices opens its own list, with All at the top. The chosen source shows as a chip in the search field.

**Pause** is in the More menu of every Data page. It holds the values still until someone resumes or leaves Data, with Resume in the bar beside the menu. See [data.md](features/data.md#pausing).

**Devices** live under Settings > Connections, each under the connection it comes through. A device's page says what it is and when it was last heard, links to its data, and is where an admin names it. The name shows wherever its data does.

## Search

One search for the whole app: data paths, Settings pages, installed plugins and the catalog, and later web apps. It replaces the search on the Data page.

- **Wide screens:** a search field in the bar at the top of every page.
- **Phone:** a round button at the right of the bottom row, which opens the field.

Settings has a search of its own at the top of its first page and of the boat's page. It finds the pages and the single settings on them, and a result leads straight to its setting. The pages below them don't repeat the search. It finds the installed plugins and their single settings as well, and such a result opens the plugin's page in Plugins at that setting. A long plugin form also has a search box of its own.

The search for the whole app comes after the rest of the stock UI is covered. It might arrive with Home, as part of an app launcher. That's undecided.

## Plugins

One landing page with what you have and a place to add more. A plugin's settings and updates are on its own page here. The boat's page in Settings lists the installed plugins, and its search finds their settings. Both lead to that page. Notifications says when there are updates, and leads to a page that installs them one at a time or all at once.

## Notifications

The goal is one place for everything on the boat that needs the crew's attention. It's one page, which Notifications in the main menu opens. How it works is in [notifications.md](features/notifications.md). What you see depends on who you are:

| | Examples |
| --- | --- |
| **Everyone** | Data alerts, such as a low battery or shallow water |
| **Admins, also** | Server and plugin updates, errors, someone or something requesting access |

## Signing in

| The boat is set up with | What you see |
| --- | --- |
| Security enabled, public viewing allowed | Home, without signing in. The boat's page in Settings has "Sign in" |
| Security enabled, no public viewing | The sign-in page first |
| Security enabled, no users yet | [Create an admin account](features/signing-in.md#the-first-admin) in place of the sign-in page |
| Security disabled | No sign-in page. Settings says that anyone can change anything, on the row that leads to Security, where an earlier admin can enable it again |

A sign-in can end while someone is changing settings. The sign-in page then covers the page they were on, and what they entered is still there once they sign in again.

Where Security lets people request accounts, the sign-in page has [Request an account](features/signing-in.md#requesting-an-account).

A device's request is answered in Notifications too.

## Where each page goes

Every page in the stock UI. What is under **Settings** here is on the boat's page, the first row of Settings.

| Today | In the new UI |
| --- | --- |
| Dashboard | Goes away. Connection status sits with connections, plugin status with plugins, errors in Notifications, server numbers under Settings > Server |
| Webapps | Merges with Home |
| Data > Browser | Becomes **Data**, the home for data. Pause is in each page's More menu |
| Data > Metadata | Folds into Data. Admins set metadata and alerts on the piece of data itself. Every alert is also listed under **Settings > Data > Alerts** |
| Data > Connections | **Settings > Connections** |
| Data > NMEA Discovery | **Settings > Connections**, with the devices behind each NMEA 2000 connection |
| Data > Priorities | On the piece of data itself, and also under **Settings > Source priority** |
| Data > Preferences: sensor offsets | **Settings > Boat**. Also visible in Data on each piece of data they affect, with a context menu link for admins to the settings page |
| Data > Preferences: units | **Settings** for each person's own choice, a dropdown whose options show each preset's sample units. **Settings > Data > Units** for the default and for changing, importing, exporting and deleting presets, where changing a built-in preset saves a new one |
| Data > Fiddler | **Settings > Developer tools**. Maybe also in a context menu on the Data page |
| Data > BLE Manager | **Settings > Connections**, alongside the other connections |
| Apps & Plugins > Store, Configuration | **Plugins**, one landing page in the main menu, only visible to admins |
| Apps & Plugins > Store: versions | **Versions** in a plugin's More menu. The list comes from npm, so it needs the internet |
| Apps & Plugins > Store: changelog | **What's new** under a plugin's About, when its author has written release notes |
| Apps & Plugins > Store: indicators | **Checks** under a plugin's About: what the plugin registry found, or what the server can tell from the package when the registry hasn't tried it, the author's test results on each kind of computer, and how much it's used. The composite score is left out |
| Apps & Plugins > Configuration: default history provider | **Settings > History**. Notifications says when the chosen plugin isn't keeping history, and History leads to that plugin's page. A running plugin that keeps history links there from its own page |
| Server > Settings: the boat | **Settings > Boat**, with the sensor offsets |
| Server > Settings: server options | Each on the page about it. Ports, HTTPS and discovery are in **Settings > Server > Network**, with the technical ones under "Advanced". Request logging is with the server log, and API-only courses are with **Source priority** |
| Server > Settings: interfaces | **Settings > Server > Server features**, explained in plain words. It asks before disabling one this UI needs, and says how to get back |
| Server > Settings: Bluetooth | **Settings > Connections** |
| Server > Settings: data logs | **Settings > Server > Data logs**, with the files |
| Server > Settings: data timeouts, pruning other boats | **Settings > Data timeouts**, next to Source priority |
| Server > Server Logs | **Settings > Server > Server log**, with search and filters, and the data logs alongside. Plugins and connections link to the log filtered to their own messages |
| Server > Update | **Settings > Server**: the current version, and a button that installs its update. The [restart bar](features/settings.md#restarting) then finishes it. If the install can't update from here, it says to update the Docker image, or to update it the way it was installed. Notifications tells admins when an update is available. Plugin updates stay in Plugins |
| Server > Backup/Restore | **Settings > Server > Backups**. The [restart bar](features/settings.md#restarting) finishes a restore. Automatic backups come later, and shouldn't only be saved on the boat's computer |
| Security > Settings | **Settings > Security**, with single sign-on under "Advanced" |
| Security > Users | **Settings > Users** |
| Security > Devices | **Settings > Devices**, with clear names instead of IDs |
| Security > Access Requests | **Notifications**, where an admin chooses the permission and, for a device, when it expires, and approves or denies. They have no page of their own |
| Documentation | **Help**, in the More menu of every page of Settings. Pages also link to the part of the docs that explains them |
| Path Reference | **Settings > Developer tools**. Might be built into Data at some point later, low priority |
| OpenApi, AsyncApi | **Settings > Developer tools** |
| Login, Register | On the boat's page in Settings. See [Signing in](#signing-in) |

## Finding things

A check on the outline. Each should have one obvious answer.

| I want to | I'd look in |
| --- | --- |
| Change a plugin's settings | Plugins. Also the boat's page in Settings, or its search |
| Add my NMEA 2000 gateway | Settings > Connections |
| See what one device sends | Data, filtered to that source. Also its page in Settings > Connections |
| Find out why there's no wind | Data |
| Choose which GPS to use | Data, on position. Also Settings > Source priority |
| Set a low battery alarm | Data, on the battery. Also Settings > Data > Alerts |
| See depth in feet | Settings |
| Turn on dark or night colors | Settings |
| Let a new tablet connect | Notifications |
| See what needs updating | Notifications |
| See why an alarm is sounding | Notifications |
| Restart the server | The bar at the top of every page, when a change needs it. Otherwise the "…" menu on every page of Settings, or the end of the boat's page |

## Open questions

1. **How do you see how old a value is?** The stock UI uses a fading color. The pattern has to separate "hasn't changed lately" from "should have updated by now". For now a value shows as timed out only when the server says so, using the timeout set for that path. Anything more waits for a policy, which Signal K is still discussing.
2. **How do boat alarms and housekeeping share Notifications?** A dragging anchor and an available update are very different. They are in one list today, the boat's first, then access requests, then Signal K's own, and [notifications.md](specs/notifications.md) proposes the rest.
3. **Is there a "status" widget**, and where does it live?
4. **What do admins land on?** Home is the landing page for everyday users.
5. **How do you move between the plugin list and one plugin?** The list has to be easy to get around and the settings pleasant to read.

## Later

- Automatic backups
- Path Reference built into Data (low priority)
