# The main menu

**Status: [Settings](#settings), [Notifications](#notifications) and [the bar over an open app](#an-open-app) are built on the web and in the phone apps, and the rest isn't.** The web's menu today is Home, Data, Plugins, Notifications and Settings, with the dashboards as tabs or dots inside Home. The phone apps have Home, Data, Notifications and Settings. The [build order](../ROADMAP.md#the-main-menu-in-order) is in the roadmap.

The menu holds the places someone goes: the dashboards, then Data, Plugins, Notifications and Settings. What a person and a device need is in Settings. It is the same on the web, iPhone, iPad and Android, except that the phone apps have no Plugins until [it is built there](../native/PLAN.md#stages).

Drawings of every part, on each kind of screen, are in the [navigation proposal](../proposals/navigation.md). What a dashboard is and how it is arranged is in [home.md](home.md#dashboards), and what each section holds is in [structure.md](../structure.md).

## What is in it

1. **Each dashboard,** in the order someone put them, with its own icon and name. The first is Home.
2. **Data**
3. **Plugins,** on the web, for admins
4. **Notifications,** for everyone, with a count of what is waiting
5. **Settings,** for everyone

A line parts the dashboards from the rest where there is room for one. In a menu down the side of the web, Notifications and Settings are at the foot.

A dashboard has one way in on every screen, which is its place in the menu. There are no tabs, dots or swiping between them. On the web, Back returns to the page before, as it does from any place in the menu. The phone apps follow each system: on [Android](../design/android.md#moving-around) Back leads to Home, and an iPhone has no Back between tabs.

Home is headed by the boat's name, and every other dashboard by its own name.

A side menu or a rail with more places than the screen has height for scrolls.

## On each screen

| Screen | Menu |
| --- | --- |
| **Phone, web and Android** | A bar along the bottom |
| **iPhone** | The system's tab bar |
| **Tablet, web** | Down the left, as icons with small names on an upright tablet |
| **Laptop, web** | Down the left, with icons and names |
| **iPad** | The system's bar, as a sidebar or across the top. Its own button changes between them |
| **Android tablet** | A rail at the side |

### Five places on a phone

A phone's bar has room for five. With five places or fewer, all of them show. With more, the last two are always Notifications and "…", called More. The first three places fill the rest, and More lists what is left in the menu's order. So Settings and Plugins go into More first, then Data, then the dashboards from the end. Notifications never does, since an alarm has to be in sight.

| Dashboards | In the bar, for an admin on the web | In More |
| --- | --- | --- |
| **One** | Home, Data, Plugins, Notifications, Settings | |
| **Two** | Home, Sailing, Data, Notifications, More | Plugins, Settings |
| **Three** | Home, Sailing, Electrical, Notifications, More | Data, Plugins, Settings |
| **Seven** | Home, Sailing, Electrical, Notifications, More | Tanks, Engines, Anchor, Passage, then Data, Plugins, Settings |

From three dashboards up, Data is in More. The dashboards a [preset](home.md#presets) makes can fill the bar on a phone nobody has set up, and Data is in More there too. In the phone apps, two dashboards, Data, Notifications and Settings fill the bar without More.

On the web, More opens a menu above the bar. On an iPhone it is the system's own page. On Android it is a sheet, which is ours to build.

### Folding the side menu

On the web, a button at the head of the side menu folds it to icons with small names, the form it has beside an open app. An upright tablet always has that form. The screen remembers one choice, whatever page is open, and opening an app doesn't change it. That belongs to the screen and not to the person, so it is kept on the device.

## Editing the dashboards

"Edit dashboards" is in the "…" menu of every dashboard, after the item that edits the one showing, which has its name, as in "Edit Tanks". It opens one list of all the dashboards, in the menu's order, and is the same on every screen. The [drawings](../proposals/navigation.md#editing-the-dashboards) show it on each.

| To | In the list |
| --- | --- |
| **Name one** | Its name is a field |
| **Change its icon** | Touch the icon, which opens the icons to choose from |
| **Order them** | Drag the handle at the end of the row. Touching the handle offers "Move up" and "Move down", for a wet screen or a keyboard |
| **Remove one** | The trash button in its row. A dashboard with something on it asks first |
| **Add one** | "Add a dashboard", the last row. It offers what [a preset](home.md#presets) can make, and an empty one |

- **Home stays first.** Its row has no field, trash button or handle, since it keeps its name and can't be moved or removed.
- **The menu stays in view and follows each change.** On a phone the list stands on the bar, and beside a side menu it leaves the menu clear.
- **Nothing is saved until Done.** Cancel leaves the dashboards as they were. For an admin, Done asks [whom it is for](home.md#saving), as it does after editing a dashboard.
- **This is the only place for it.** A dashboard's heading and its place in the menu are never fields, and the page bar has no button that removes a dashboard.
- **The phone apps have the same list.** An iPhone's own bar can be reordered, from Edit in its More page when there are more than five places, but it can't name, add or remove one. If that Edit is offered as well, it saves the same order, keeps Home first, and keeps Notifications in the bar.

## Notifications

Notifications is a place in the menu, just before Settings, at every size of screen. Its address stays `/notifications`. A number counts what is waiting, in the color of the most urgent, on its icon where the menu is a phone's bar or icons, and at the end of its row in the full side menu.

That is its one place on every page. A message over the page can lead there too. The menu stays while an app is open, and Notifications with it, so the bar over the app has none. On a phone its tab [always shows](#five-places-on-a-phone).

## An open app

An app opens under a slim bar of ours. It holds, from the left:

- **Back**
- **The app's name**
- **"…",** a menu with "Reload", and "Open in new tab" on the web

Back leads to the page before the app, whatever was done inside it, or to Home when the app was opened from a link. Safari before 26.2 and Firefox before 147 can't tell the app's own steps apart, so there it always leads Home. Reload keeps the page of the app that is open. The bar is there while an app loads, when it fails, and when it is gone. An app shown on a dashboard has no bar.

The rest of the screen is the app's:

- **On a wide screen of the web,** the menu stays beside it, folded to icons.
- **On a phone,** the tabs stay under it, on the web and in both phone apps. This is to begin with. The bar and the tabs together take about 105 px from the app, and leaving the tabs out would give back about 57 px.
- **An alarm still shows over the app,** just under the bar, and an app that went full screen still leaves it. How each phone does that is in the [native design system](../native/design-system.md#servers).

**A page of the web UI inside a phone app has the phone's own bar and tabs,** and draws neither itself. The boat's settings open this way. The apps mark such a page, and the web UI then leaves out its menu, Back on the page they opened, and what every page of Settings has in its "…" menu. The app's "…" menu has those after "Reload": "Help", and "Standard admin UI" for admins. Further in, the page keeps its own Back, and a page with something of its own to do keeps its "…" menu. The mark changes only what is drawn, so it opens nothing to anyone.

**The app asks before it leaves unsaved settings,** in the words the web UI has for them. It marks its page while something isn't saved, and the apps read that before Back and Reload. On Android they do before Help, the standard admin UI and the tabs too, which close the page there. On iOS the page stays open under those. Touching an alarm never asks, so on Android it closes the page with its changes.

## Settings

Settings is in the menu for everyone. Its first row is the boat, and the rest belongs to this person and this device. There is no Account.

| Row | Leads to | Where |
| --- | --- | --- |
| **The boat's name,** or "Signal K" for a boat without one, with who is signed in under it, "Not signed in", or "Security is disabled, so nobody signs in" | [The boat's page](#the-boats-page) | Everywhere |
| **Boats** | The list of boats, to switch, add and remove | The phone apps. Home keeps its own way to switch |
| **Appearance** and **Alerts,** under "This iPhone" or "This phone" | Each its own page | The phone apps |
| **Privacy policy** | The policy, in the browser | The phone apps |

On the web, colors, units, sound and the Home background are on the first page itself, under the boat's row. Every page of Settings there has Help, which is Signal K's documentation, in its "…" menu, and the standard admin UI for admins.

On an iPad or an Android tablet the heading names that device in the same way.

### The boat's page

It is titled with the boat's name, and holds:

1. **Who is signed in,** with Sign out. Someone who isn't signed in has Sign in there on the web. In the phone apps they have Request access and Sign in with a password, or See the request while one is waiting.
2. **Preferred units,** in the phone apps, since the boat keeps the choice.
3. **The boat's settings,** for admins, in the groups that [Settings](../features/settings.md#the-boat) lists. Restart Signal K is with them, under Server.

Someone who isn't an admin sees the same Settings, and a boat's page without the boat's settings.

### Searching

The search on the first page of Settings still finds the boat's settings, for admins. The boat's page has the same search. The phone apps have no search in Settings.

## Addresses

No address stops working.

| Address | Opens |
| --- | --- |
| `/settings` | The first page of Settings, for everyone |
| `/settings/server` | The boat's page, for everyone. It takes a search as `?q=` and a setting as `?setting=` |
| `/settings?setting=version` | The version on the boat's page, since that address was in a release and the version moves there |
| Any other page under `/settings/` | The page of that setting, for admins. Its Back leads to the boat's page |
| `/preferences` | The first page of Settings, which holds what was there |
| `/?page=` and a dashboard's id | That dashboard. Home is `/`. The address says `page` because released versions do |
| `/notifications`, `/data`, `/plugins`, `/apps/` and an app's id | The same as today |
