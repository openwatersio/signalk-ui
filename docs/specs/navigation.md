# The main menu

**Status: not built.** The menu today is Home, Data and Plugins, then Settings, Notifications and Account, with Home's pages as tabs or dots inside Home. The [build order](../ROADMAP.md#the-main-menu-in-order) is in the roadmap.

The menu holds the places someone goes: Home's pages, then Data, Plugins and Settings. Notifications is a bell on every page, and what a person and a device need is in Settings. It is the same on the web, iPhone, iPad and Android, except that the phone apps have no Plugins until [it is built there](../native/PLAN.md#stages).

Drawings of every part, on each kind of screen, are in the [navigation proposal](../proposals/navigation.md). What a page is and how it is arranged is in [home.md](home.md#pages), and what each section holds is in [structure.md](../structure.md).

## What is in it

1. **Each of Home's pages,** in the order someone put them, with the page's own icon and name. The first is Home.
2. **Data**
3. **Plugins,** on the web, for admins
4. **Settings,** for everyone

A line parts the pages from the rest where there is room for one. In a menu down the side of the web, Settings is at the foot.

A page has one way in on every screen, which is its place in the menu. Home has no tabs, dots or swiping of its own.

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

A phone's bar has room for five. With five places or fewer, all of them show. With more, the first four show and the fifth is "…", called More, which lists what is left in the same order.

| Pages | In the bar, for an admin on the web | In More |
| --- | --- | --- |
| **One** | Home, Data, Plugins, Settings | |
| **Three** | Home, Sailing, Electrical, Data, More | Plugins, Settings |
| **Seven** | Home, Sailing, Electrical, Tanks, More | Engines, Anchor, Passage, then Data, Plugins, Settings |

From four pages up, Data is in More. In the phone apps, three pages, Data and Settings fill the bar without More.

On the web, More opens a menu above the bar. On an iPhone it is the system's own page. On Android it is a sheet, which is ours to build.

### Folding the side menu

On the web, a button at the head of the side menu folds it to icons with small names, the form it has on an upright tablet and beside an open app. The screen remembers whether it is folded. That belongs to the screen and not to the person, so it is kept on the device.

## The bell

Notifications is a bell beside each page's buttons, in the same corner on every page and every size of screen. It opens Notifications, whose address stays `/notifications`. As the bell in the menu does today, it counts what is waiting and takes the color of the most urgent.

It has no place in the menu, so a menu full of pages never pushes it out of sight.

## An open app

An app opens under a slim bar of ours. It holds, from the left:

- **Back**
- **The app's name**
- **The bell**
- **"…",** a menu with "Open in new tab" on the web

The rest of the screen is the app's:

- **On a wide screen of the web,** the menu stays beside it, folded to icons.
- **On a phone,** the tabs stay under it, on the web and in both phone apps. This is to begin with. The bar and the tabs together take about 105 px from the app, and leaving the tabs out would give back about 57 px.
- **An alarm still shows over the app,** and an app that went full screen still leaves it. How each phone does that is in the [native design system](../native/design-system.md#servers).

## Settings

Settings is in the menu for everyone. Its first row is the boat, and the rest belongs to this person and this device. There is no Account.

| Row | Leads to | Where |
| --- | --- | --- |
| **The boat's name,** with who is signed in under it | [The boat's page](#the-boats-page) | Everywhere |
| **Boats** | The list of boats, to switch, add and remove | The phone apps. Home keeps its own way to switch |
| **Preferences** | Colors, units, sound and the Home background | The web |
| **Appearance** and **Alerts,** under "This iPhone" or "This phone" | Each its own page | The phone apps |
| **Help** | Signal K's documentation | The web |
| **Standard admin UI** | `/admin/` | The web, for admins |
| **Privacy policy** | The policy, in the browser | The phone apps |

On an iPad or an Android tablet the heading names that device in the same way.

### The boat's page

It is titled with the boat's name, and holds:

1. **Who is signed in,** with Sign out. Someone who isn't signed in has Sign in there on the web. In the phone apps they have Request access and Sign in with a password, or See the request while one is waiting.
2. **The boat's settings,** for admins, in the groups [Settings](../features/settings.md) has today. Restart Signal K is with them, under Server.

Someone who isn't an admin sees the same Settings, and a boat's page with only the first of these.

### Searching

The search on the first page of Settings still finds the boat's settings, for admins. The boat's page has the same search.

## Addresses

No address stops working.

| Address | Opens |
| --- | --- |
| `/settings` | The first page of Settings, for everyone |
| `/settings/server` | The boat's page, for everyone. It takes the search and the setting that `/settings` takes today, as `?q=` and `?setting=` |
| `/settings?setting=version` | The version on the boat's page, since that address was in a release and the version moves there |
| `/settings/` and any page under it | The same page as today, for admins. Its Back leads to the boat's page |
| `/?page=` and a page's id | That page. The first page is `/` |
| `/preferences`, `/notifications`, `/data`, `/plugins`, `/apps/` and an app's id | The same as today |

## Open questions

A builder needs an answer to each of these. The proposal doesn't have one.

- **Editing pages in the menu.** Adding, naming, ordering and removing a page move to the menu while editing. A side menu has room for that. A phone's bar shows four places, the system's bar on an iPhone can't hold a field or a drag of ours, and a folded menu has little room for a name.
- **Going back between pages.** Turning a page of Home today leaves nothing for Back to return to. Places in a menu usually do.
- **Pages that are there from the start.** The [presets](home.md#presets) give a new Home up to five pages, which would put Data in More on a phone nobody has set up.
- **How a page is headed.** The first is headed by the boat's name. Whether the others are headed by their own name on every screen, or only on a phone as today, isn't settled.
- **What Settings says for someone who isn't signed in,** and on a boat with security off, in the line under the boat's name.
- **Units in the phone apps.** Today both have a row for it in Account, beside the boat's. Where it goes in Settings isn't settled: on the first page, or on the boat's page, since the boat keeps the choice.
- **What else the menu over an open app holds,** in the phone apps above all, where there is no new tab to open.
- **Plugins for someone who isn't an admin.** It is left out of their menu today, and the proposal says that every place always shows.
- **What the fold button changes.** Whether an upright tablet can open its menu, and whether opening it beside an app is remembered apart from the rest.
- **More places than a side menu or a rail can show** on a short screen.
