# The main menu

**Status: built on the web, except for [the layout on a phone](#on-a-phone). The apps have the dashboards in the menu, Settings, Notifications and [the bar over an open app](#an-open-app).** Both have the layout on a phone, and edit the dashboards where someone has arranged them, except for what is on one. With security off the web keeps an arrangement in its browser, so the apps have none to edit. Until it is built on the web, a phone's browser has five places in a bar along the bottom, with the rest behind More. The [build order](../ROADMAP.md#the-main-menu-in-order) for the rest and for the phone apps is in the roadmap.

The menu holds the places someone goes: the dashboards, then Data, Plugins, Notifications and Settings. What a person and a device need is in Settings. Where there is room for it at the side or along the top, it is the same on the web, iPad and Android, and it stays in sight. [A phone](#on-a-phone) has the dashboards under their name in the bottom row, Notifications as a bell, and the rest behind a button. The iPhone and iPad app has no Plugins until [it is built there](../native/PLAN.md#stages).

What a dashboard is and how it is arranged is in [home.md](home.md#dashboards), and what each section holds is in [structure.md](../structure.md).

## What is in it

1. **Each dashboard,** in the order someone put them, with its own icon and name. Everyone starts with one called Home.
2. **Data**
3. **Plugins,** on the web and Android, for admins
4. **Notifications,** for everyone, with a count of what is waiting
5. **Settings,** for everyone

A line parts the dashboards from the rest where there is room for one. In a menu down the side of the web, Notifications and Settings are at the foot.

A dashboard has one way in on every screen, which is its place in the menu. On [a phone](#on-a-phone) that place is the dashboard's name in the bottom row. On the web, Back returns to the page before, as it does from any place in the menu. In the phone apps Back from a place that opened over a dashboard leads to that dashboard. On [Android](../design/android.md#moving-around), from a place beside the menu and from any dashboard but the first, it leads to Home.

On a screen wider than a phone, the first dashboard is headed by the boat's name, unless an app is shown on it, and every other one by its own name. A dashboard without an icon has a plain one in the menu, and nothing is saved for it.

A side menu or a rail with more places than the screen has height for scrolls, above Notifications and Settings, which stay in sight.

## On each screen

| Screen | Menu |
| --- | --- |
| **Phone** | [A row along the bottom](#on-a-phone) |
| **Tablet and laptop, web** | Down the left, as [icons with small names](#the-side-menu) |
| **iPad** | The system's bar, as a sidebar or across the top. Its own button changes between them. A narrow window has a bar at the bottom with five places, the last of which is More when there are more than five |
| **Android tablet** | A rail at the side |

### On a phone

A dashboard is what someone wants from day to day, and Data and Settings are opened now and then. So on a phone the dashboard that shows has the middle of the bottom row, and the rest is behind a menu beside it.

| Where | What is there |
| --- | --- |
| **Bottom row** | The menu at the left, with Data, Plugins for admins, and Settings. The dashboard that shows in the middle, with its icon and name. Search at the right |
| **Top, at the left** | The boat's name. In the phone apps it is where someone switches boats |
| **Top, at the right** | The dashboard's own buttons, its "…" menu, and the bell for [Notifications](#notifications) in the corner |

- **Swiping the dashboard's name goes to the next or the previous one,** in order, and stops at each end. The swipe is on the name alone, so dragging a chart still pans the chart.
- **Touching the name lists every dashboard,** with a mark on the one that shows. Everything the swipe does can be done there. With only one dashboard the name does neither.
- **The row is the same size on every dashboard** and doesn't depend on scrolling to get small, since most dashboards don't scroll. A dashboard leaves room for it, so nothing is under it at the end.
- **Data, Plugins, Settings and Notifications open over the dashboard, with Back,** and have no bottom row. Back leads to the dashboard.
- **Search finds dashboards and apps,** and will hold [the search for everything](../structure.md#search).
- **An alarm has a red line above the bottom row,** or at the foot of a page without one, on every page but Notifications. It has room of its own, so it covers no button of a chart while the panel under it is closed.
- **A dashboard with an app shown in place** has its widgets in [a panel joined to the row](home.md#on-other-screens).

A phone on its side has the same row on an iPhone. On the web and Android the menu is at the side there, as on a tablet.

### The side menu

On the web, the side menu is icons with small names on every screen wider than a phone, and beside an open app. A tablet has it on the left and not across the top, where a bar has room for about six places and the other dashboards would be out of sight. It has one width, so a dashboard has the same room whatever is open. A long name is cut short, and hovering shows all of it.

## Editing the dashboards

"Edit" in the "…" menu of a dashboard starts editing, as holding something on it does. Everything about the dashboards is then changed where it shows.

There is no separate screen for arranging them. That would change them away from where they are, and be one more screen to learn.

| To | While editing |
| --- | --- |
| **Name it** | Its heading is a field. On a phone, and for a first dashboard headed by the boat's name, the field takes the place of the boat's name |
| **Change its icon** | Touch the icon beside the name, which opens the icons to choose from |
| **Add one** | "Dashboard", the last of what the "+" button lists. It goes on to an empty one, and what each [template](home.md#templates) can make. The new one shows at once, with its name selected to be typed over |
| **Order them** | Drag one to its place in the menu, where each has a handle. On a phone that is the list of dashboards. All of it can be dragged, not only the handle. "Move earlier" and "Move later" in the "…" menu do the same without a drag, for a wet screen or a keyboard |
| **Remove it** | "Remove dashboard" in the "…" menu. A dashboard with something on it asks first. The last one left can't be removed |
| **Change another one** | Touch it in the menu. It opens, still being edited, and takes the changes along |

- **On a phone the list of dashboards also has "Add a dashboard",** at its end, while editing. The menu and search can't be opened then.
- **The apps don't drag in a menu at the side or along the top,** which is the system's own there. "Move earlier" and "Move later" order them. "Add a dashboard" is in the "…" menu there, since nothing else can be added yet.
- **On a phone the bell makes room for the name while editing.** A notification still pops up when it arrives, below the top row, so it never covers Done. An alarm keeps its line.
- **The others make way** for a dashboard that is being dragged.
- **Outside editing nothing in the menu can be dragged,** so a touch that slips still opens the place it was on.
- **Home is a dashboard like any other.** It can be named, given another icon, moved and removed. It is called Home, with a house, until someone changes that, and it keeps both when another is put before it. Whichever dashboard is first is the one that `/` opens.
- **The menu follows each change,** and the dashboard that is showing stays the one that shows wherever it is moved.
- **Nothing is saved until Done.** Cancel leaves the dashboards as they were. When the one that is showing was added, or the one the editing started on was removed, it goes back to where the editing started. For an admin, Done asks [whom it is for](home.md#saving).

## Notifications

Notifications is a place in the menu, just before Settings, on every screen wider than a phone. On a phone it is a bell in the top right corner. Its address stays `/notifications`. A number counts what is waiting, in the color of the most urgent, on its icon.

That is its one place on every page. The menu stays put when the page changes, and so does the bell: it is always last, in the corner, and a page's own buttons are to the left of it. An open app has it too. [Editing](#editing-the-dashboards) hides it, and so does what opens over a page with its own way to close it, such as adding a boat, or on Android a form.

A message over the page can lead there too. An alarm shows over an open app by itself.

## An open app

An app opens under a slim bar of ours. It holds, from the left:

- **Back**
- **The app's name**
- **"…",** a menu with the other places where the main menu isn't there, then "Reload", and "Open in new tab" on the web
- **The bell,** on a phone

Back leads to the page before the app, whatever was done inside it, or to Home when the app was opened from a link. Safari before 26.2 and Firefox before 147 can't tell the app's own steps apart, so there it always leads Home. Reload keeps the page of the app that is open. The bar is there while an app loads, when it fails, and when it is gone. An app shown on a dashboard has no bar.

The rest of the screen is the app's:

- **On a wide screen of the web,** the menu stays beside it.
- **On a phone, upright or on its side,** nothing is under it or beside it, on the web and in both phone apps. A chart needs the height more than someone looking at it needs the menu. The phone apps do the same on a tablet.
- **The other places are in "…",** two touches away: Data, Plugins for admins on the web and Android, and Settings, with Notifications where there is no bell. The phone apps list every place but the one the app was opened from, which is where Back leads. The dashboards aren't there on the web, since Back leads to them.
- **Coming back** to the place the app was opened from finds the app still open on iOS and Android. On Android it loads again.
- **An alarm still shows over the app,** just under the bar or at the foot of a phone’s screen, and an app that went full screen still leaves it. How each phone does that is in the [native design system](../native/design-system.md#servers).

**A page of the web UI inside a phone app has the phone's own bar and tabs,** and draws neither itself. It is a page like the app's own, so it keeps the tabs that an open app gives up. The boat's settings open this way. The apps mark such a page, and the web UI then leaves out its menu, Back on the page they opened, and what every page of Settings has in its "…" menu. The app's "…" menu has those after "Reload": "Help", and "Standard admin UI" for admins. Further in, the page keeps its own Back, and a page with something of its own to do keeps its "…" menu. The mark changes only what is drawn, so it opens nothing to anyone.

**The app asks before it leaves unsaved settings,** in the words the web UI has for them. On iOS the web UI marks its page while something isn't saved. On Android the app asks the page what a browser would. Both do so before Back and Reload, and on Android before Help, the standard admin UI and the tabs too, which close the page there. On iOS the page stays open under those. Only touching the tab that is already open leaves it there without asking, since the system goes back to the start by itself. Touching an alarm never asks. On Android it closes the page with its changes, and on iOS an alarm on another boat does.

## Settings

Settings is in the menu for everyone. Its first row is the boat, and the rest belongs to this person and this device. There is no Account, and the person has no place of their own in the menu: who is signed in is on [the boat's page](#the-boats-page).

| Row | Leads to | Where |
| --- | --- | --- |
| **The boat's name,** or "Signal K" for a boat without one, with who is signed in under it, "Not signed in", or "Security is disabled, so nobody signs in" | [The boat's page](#the-boats-page) | Everywhere |
| **Boats** | The list of boats, to switch, add and remove | The phone apps. Home keeps its own way to switch |
| **Appearance** and **Alerts,** under "This iPhone" or "This phone" | Each its own page | The phone apps |
| **Privacy policy** | The policy, in the browser | The phone apps |

On the web, colors, the background, units and sound are on the first page itself, under the boat's row. Its headings are Server, Appearance, Preferences and Sound. Every page of Settings there has Help, which is Signal K's documentation, in its "…" menu. Admins also have Restart Signal K and the standard admin UI in it.

On an iPad or an Android tablet the heading names that device in the same way.

### The boat's page

It is titled with the boat's name, and holds:

1. **Who is signed in,** with Sign out. Someone who isn't signed in has Sign in there on the web. In the phone apps they have Request access and Sign in with a password, or See the request while one is waiting.
2. **Preferred units** and **Background,** in the phone apps, since the boat keeps both choices.
3. **The boat's settings,** for admins, in the groups that [Settings](../features/settings.md#the-boat) lists. Restart Signal K is with them. In the phone apps it is under Server. On the web it is the last thing on the page, after the installed plugins.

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
| `/settings/photos` | The photos for the background, for everyone |
| Any other page under `/settings/` | The page of that setting, for admins. Its Back leads to the boat's page |
| `/preferences` | The first page of Settings, which holds what was there |
| `/` | The first dashboard |
| `/dashboard/` and a dashboard's name | That dashboard, so a link to it can be saved or shared. The first has one too, which stays its own wherever it is moved. See [Dashboards](#dashboards) |
| `/dashboard/` and a dashboard's id | That dashboard, unless another goes by that name. The address becomes the one by name |
| `/?page=` and a dashboard's id | The same, since that address was in releases. No name counts there |
| `/dashboard/` or `/?page=` and anything else | The first dashboard |
| `/notifications`, `/data`, `/plugins`, `/apps/` and an app's id | The same as today |

### Dashboards

A dashboard's address is what the menu calls it, in lower case, with a hyphen for whatever isn't a letter or a number.

| Name | Address |
| --- | --- |
| Sailing | `/dashboard/sailing` |
| Météo & Vagues | `/dashboard/meteo-vagues`. Latin letters lose their accents |
| Skipper's view | `/dashboard/skippers-view`. An apostrophe leaves no hyphen |
| セーリング | `/dashboard/セーリング`. Other scripts keep their letters |
| ⛵ | `/dashboard/` and its id, as no letter or number is left |
| None | `/dashboard/home` for the first, and the id for any other, since what the menu calls it goes by its place |
| Sailing, twice | `/dashboard/sailing-4226de74`: each has its id added. A number would lead to the other one once they are moved. `/dashboard/sailing` opens the first of them |

- **Renaming a dashboard changes its address,** at the latest when the editing is done, and not while someone types. An address by the former name opens the first dashboard, as any unknown one does, unless it is also an id. Back still leads to the dashboard, because the browser's history keeps its id.
- **`/?page=` and an id always opens the same dashboard,** whatever any of them is called. It suits a display that starts at a fixed address.
- **When an address changes by itself, Back goes past the old one.** Whatever else is in the address stays, such as `?sky=storm`.
