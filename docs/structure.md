# Where things live

## Goal

Two needs come first:

1. **It doesn't hurt to look at.**
2. **I can find what I'm looking for.**

This document covers the second: what the sections are, what they're called, and where each thing goes. How it looks comes after.

## Outline

**Main menu**

- **Dashboard**: the landing page for everyday users
- **Data**: the home for the boat's data
  - Browse by path, in columns that drill down
  - Browse by source: connections and the equipment behind them
- **Extensions** (admins): what's installed, and a place to add more
- **Settings** (admins)
  - **Boat**: name, MMSI, dimensions, ship type, sensor offsets
  - **Data**: alerts, priority, data timeouts, and which extension answers questions about the past
  - **Users**
  - **Devices**: the tablets, displays and apps that sign in
  - **Security**: security on or off, public viewing, who can ask for access, and single sign-on under "Advanced"
  - **Server**: version and updates, server options, logs, backups
  - **Developer tools**: Fiddler, Path Reference, OpenApi, AsyncApi

**On every page**

- **Notifications**: everything that needs attention or action. A bell at the top right of every page, with a dot when something is waiting. While an app is open it's at the foot of the main menu
- **Current user**: preferences (including units), help, sign in and sign out. Top right on desktop, in the menu on mobile. While an app is open it's at the foot of the main menu, next to the bell
- **Search**: one search for the whole app. See [Search](#search)

## Dashboard

For now it could be the app list. Eventually it should be customizable. If it doesn't show every app, there has to be a way to get to the full list. How is open; maybe something like the Apps launcher on a Mac. The plan for it is in [dashboard.md](dashboard.md).

## Data

A richer interface to the boat's data. Normal users can browse it when they're looking for something specific. Admins can also change settings.

**A piece of data** opens into a richer view of it. Admins can set its metadata, alerts and source priority there. Any sensor offsets that affect it are visible, with a context menu link for admins to edit them in Settings. The raw JSON is available but isn't the default.

**Sources** is one interface for connections and the boat's equipment, whatever they connect through. Maybe you can filter it by protocol (NMEA, Bluetooth and so on). From a connection you can view its status and browse the data coming through it. Admins can add a new connection, and turn Bluetooth on or off.

## Search

One search for the whole app: data paths, Settings pages, installed extensions and the catalog, and later web apps. It replaces the search on the Data page.

- **Wide screens:** a search field in the bar at the top of every page.
- **Phone:** the main menu as a floating bar of tabs at the bottom, with a round search button beside it, as in iOS apps.

It comes after the rest of the stock UI is covered. It might arrive with the Dashboard, as part of an app launcher. That's undecided.

## Extensions

One landing page with what you have and a place to add more. An extension's settings and updates are on its own page here, not under Settings. Notifications says when there are updates, and leads to a page that installs them one at a time or all at once.

## Notifications

Things that need attention or action appear in one place. What you see depends on who you are:

| | Examples |
| --- | --- |
| **Everyone** | Data alerts, such as a low battery or shallow water |
| **Admins, also** | Server and extension updates, errors, someone or something asking for access |

## Signing in

| The boat is set up with | What you see |
| --- | --- |
| Security on, public viewing allowed | The Dashboard, without signing in. The current user link says "Sign in" |
| Security on, no public viewing | The sign-in page first |
| Security off | No sign-in page. A notification says the boat is open to anyone on the network, with a link to turn security on |

Asking for an account is on the sign-in page. An admin approves it from Notifications.

## Where each page goes

Every page in the stock UI.

| Today | In the new UI |
| --- | --- |
| Dashboard | Goes away. Connection status sits with connections, plugin status with extensions, errors in Notifications, server numbers under Settings > Server |
| Webapps | Merges with the new Dashboard |
| Data > Browser | Becomes **Data**, the home for data |
| Data > Metadata | Folds into Data. Admins set metadata and alerts on the piece of data itself. Every alert is also listed under **Settings > Data > Alerts** |
| Data > Connections | You get to connections from Data |
| Data > NMEA Discovery | Becomes part of Data, probably as a "Sources" view |
| Data > Priorities | On the piece of data itself, and also under **Settings > Data > Priority** |
| Data > Preferences: sensor offsets | **Settings > Boat**. Also visible in Data on each piece of data they affect, with a context menu link for admins to the settings page |
| Data > Preferences: units | **User preferences**. Admins can also set the default for all users |
| Data > Fiddler | **Settings > Developer tools**. Maybe also in a context menu on the Data page |
| Data > BLE Manager | Part of the same Sources view in Data |
| Apps & Plugins > Store, Configuration | **Extensions** (probable name), one landing page in the main menu, only visible to admins |
| Apps & Plugins > Store: versions | **Choose a version** in an extension's More menu. The list comes from npm, so it needs the internet |
| Apps & Plugins > Configuration: default history provider | **Settings > History**. Notifications says when the chosen extension isn't running. A running extension that keeps history links there from its own page |
| Server > Settings: the boat | **Settings > Boat**, with the sensor offsets |
| Server > Settings: server options | **Settings > Server**, with the technical ones under "Advanced" and explained in plain words |
| Server > Settings: Bluetooth | With sources in Data |
| Server > Settings: data logs | With the server logs |
| Server > Settings: data timeouts | **Settings > Data**, next to Priority |
| Server > Server Logs | **Settings > Server > Logs**, with search and filters, and the data logs alongside. Extensions and connections link to the log filtered to their own messages |
| Server > Update | **Settings > Server**: current version, what's new, and one button that updates, restarts and says when it's back. Offers a backup first. If the install can't update from here, it shows the steps for that setup. Notifications tells admins when an update is available. Extension updates stay in Extensions |
| Server > Backup/Restore | **Settings > Server > Backups**, showing when the last one was made. Restoring restarts the server and says when it's back. Automatic backups come later, and shouldn't only be saved on the boat's computer |
| Security > Settings | **Settings > Security**, with single sign-on under "Advanced" |
| Security > Users | **Settings > Users** |
| Security > Devices | **Settings > Devices**, with clear names instead of IDs |
| Security > Access Requests | Arrive in Notifications, where an admin can approve or deny them. Also at the top of Users or Devices until someone does |
| Documentation | A **Help** link in the same menu as the current user. Pages also link to the part of the docs that explains them |
| Path Reference | **Settings > Developer tools**. Might be built into Data at some point later, low priority |
| OpenApi, AsyncApi | **Settings > Developer tools** |
| Login, Register | Through the current user link. See [Signing in](#signing-in) |

## Finding things

A check on the outline. Each should have one obvious answer.

| I want to | I'd look in |
| --- | --- |
| Change a plugin's settings | Extensions |
| Add my NMEA 2000 gateway | Data, by source |
| Find out why there's no wind | Data |
| Choose which GPS to use | Data, on position. Also Settings > Data > Priority |
| Set a low battery alarm | Data, on the battery. Also Settings > Data > Alerts |
| See depth in feet | Current user > Preferences |
| Let a new tablet connect | Notifications. Also Settings > Devices |
| See what needs updating | Notifications |
| See why an alarm is sounding | Notifications |
| Restart the server | Settings > Server |

## Open questions

1. **Names.** "Extensions" is probable. "Sources" is a working name.
2. **How do you see how old a value is?** The stock UI uses a fading color. The pattern has to separate "hasn't changed lately" from "should have updated by now". For now a value shows as timed out only when the server says so, using the timeout set for that path. Anything more waits for a policy, which Signal K is still discussing.
3. **How do boat alarms and housekeeping share Notifications?** A dragging anchor and an available update are very different.
4. **Is there a "status" widget**, and where does it live?
5. **What do admins land on?** The Dashboard is the landing page for everyday users.
6. **How do you move between the extension list and one extension?** The list has to be easy to get around and the settings pleasant to read.

## Later

- Automatic backups
- Path Reference built into Data (low priority)
