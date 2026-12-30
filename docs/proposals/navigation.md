# Dashboards in the main menu

Dashboards join the main menu, Notifications keeps a place there, and Account becomes part of Settings.

Pictures under "Today" are screenshots. Every other picture is a drawing: real pages with a drawn menu around them, and made-up dashboards named Tanks, Engines, Anchor and Passage. The phone apps are drawn around the web's Home, which is what the [widgets proposal](https://github.com/openwatersio/signalk-ui/pull/107) gives them.

## Today

### The web

The menu is Home, Data and Plugins, then Settings, Notifications and Account. Dashboards are tabs at the top of Home, or dots on a phone.

| Phone | Tablet | Laptop |
| --- | --- | --- |
| <img src="navigation/today-web-phone.png" alt="Home in the web UI on a phone, with five tabs along the bottom and three dots for its dashboards" width="200"> | <img src="navigation/today-web-tablet.png" alt="Home on an upright tablet, with the menu as icons down the side and the dashboards as tabs at the top" width="300"> | <img src="navigation/today-web-desktop.png" alt="Home on a laptop, with the menu down the side and the dashboards as tabs at the top" width="420"> |

### The phone apps

The tabs are Home, Data, Notifications and Account. Home is the only dashboard.

| iPhone | iPad | Android | Android tablet |
| --- | --- | --- | --- |
| <img src="navigation/today-iphone-home.png" alt="Home on an iPhone with four tabs in a floating bar" width="180"> | <img src="navigation/today-ipad-home.png" alt="Home on an iPad with the four places in a sidebar" width="300"> | <img src="navigation/today-android-home.png" alt="Home on Android with four places in a bar at the bottom" width="180"> | <img src="navigation/today-android-tablet-home.png" alt="Home on an Android tablet with four places in a rail at the side" width="300"> |

### What Account holds

| Web, on a phone | Web, on a laptop | iPhone | iPhone, the boat's row | Android |
| --- | --- | --- | --- | --- |
| <img src="navigation/today-web-phone-account.png" alt="The web's Account menu on a phone" width="180"> | <img src="navigation/today-web-desktop-account.png" alt="The web's Account menu on a laptop" width="300"> | <img src="navigation/today-iphone-account.png" alt="Account on an iPhone" width="180"> | <img src="navigation/today-iphone-servers.png" alt="The list of boats on an iPhone, titled Servers" width="180"> | <img src="navigation/today-android-account.png" alt="Account on Android" width="180"> |

| | Web | iPhone and iPad | Android |
| --- | --- | --- | --- |
| Who is signed in | The name, at the top | Under the boat's name | Under the boat's name |
| The boats | | The boat's row opens the list, to switch, add and remove | The boat's row switches, and Servers opens the list |
| Settings | On a phone, for admins | For admins. It opens the web's Settings | For admins. It opens the web's Settings |
| Preferences | Yes | | |
| This device | In Preferences | Appearance and Alerts | Alerts and Appearance |
| Signing in | Sign in | Request access, Sign in with a password, See the request | The same three |
| Sign out | Yes | Yes | Yes |
| Help | Yes | | |
| Standard admin UI | For admins | | |
| Restart Signal K | For admins | | |
| Privacy policy | | Yes | Yes |

Both phone apps also switch boats from Home: a button on the iPhone, and the boat's name on Android.

### An open app

An app has no bar of ours. On the web the menu stays beside it or under it. In the phone apps it takes the whole screen. An alarm shows over it, and an app that went full screen leaves full screen.

| Laptop | Phone |
| --- | --- |
| <img src="navigation/today-web-desktop-app-alarm.jpg" alt="KIP open beside the menu on a laptop, with an alarm over it and a count on the bell" width="460"> | <img src="navigation/today-web-phone-app-alarm.jpg" alt="KIP open on a phone above the tabs, with an alarm over it" width="200"> |

## Dashboards in the menu

Each dashboard is a place in the menu, first in the list. Home's own tabs and dots go away.

In these drawings a bell is beside each page's buttons, which was [not chosen](#not-chosen-a-bell-beside-each-pages-buttons): Notifications has a place in the menu, before Settings, and is the fourth of a phone's five places. Account is gone, as [its section](#account) describes.

### On a phone

Five places fit. When there are more, the fifth is "…" and holds the rest.

| One dashboard | Three dashboards | Seven dashboards | "…" |
| --- | --- | --- | --- |
| <img src="navigation/web-phone-one.png" alt="Home, Data, Plugins and Settings along the bottom" width="200"> | <img src="navigation/web-phone-three.png" alt="Home, Sailing, Electrical, Data and More along the bottom" width="200"> | <img src="navigation/web-phone-many.png" alt="Home, Sailing, Electrical, Tanks and More along the bottom" width="200"> | <img src="navigation/web-phone-more.png" alt="More open, with Engines, Anchor and Passage, then Data, Plugins and Settings" width="200"> |

### On a tablet

The menu on the left:

<img src="navigation/web-tablet-left.png" alt="A tablet with Home, Sailing, Electrical, Data and Plugins down the left, and Settings at the foot" width="700">

The menu on top, with a button that opens it at the side:

<img src="navigation/web-tablet-top.png" alt="A tablet with the same places in a bar across the top" width="700">

On top with seven dashboards. The bar is full at six, so one dashboard, Data, Plugins and Settings are behind "…":

<img src="navigation/web-tablet-top-many.png" alt="A tablet with six dashboards in the bar across the top, then More" width="700">

**On the left is better.** It holds every dashboard by name, where the bar on top holds six.

### On a laptop

| Three dashboards | Seven dashboards |
| --- | --- |
| <img src="navigation/web-desktop-three.png" alt="A laptop with three dashboards, then Data and Plugins, down the left" width="440"> | <img src="navigation/web-desktop-many.png" alt="A laptop with seven dashboards, then Data and Plugins, down the left" width="440"> |

A button at the head of the menu folds it to icons, as it already is on an upright tablet and beside an open app. The screen remembers the choice.

| Open | Folded, three dashboards | Folded, seven dashboards |
| --- | --- | --- |
| <img src="navigation/web-desktop-unfolded.png" alt="A laptop with a button beside the logo that folds the menu" width="290"> | <img src="navigation/web-desktop-folded-three.png" alt="A laptop with the menu folded to icons with small names, for three dashboards" width="290"> | <img src="navigation/web-desktop-folded-many.png" alt="A laptop with the menu folded to icons with small names, for seven dashboards" width="290"> |

### iPhone and iPad

The system's own tab bar. Plugins is not in the phone apps.

| One dashboard | Three dashboards | Seven dashboards | More |
| --- | --- | --- | --- |
| <img src="navigation/iphone-one.png" alt="An iPhone with Home, Data and Settings in the tab bar" width="200"> | <img src="navigation/iphone-three.png" alt="An iPhone with Home, Sailing, Electrical, Data and Settings in the tab bar" width="200"> | <img src="navigation/iphone-many.png" alt="An iPhone with Home, Sailing, Electrical, Tanks and More in the tab bar" width="200"> | <img src="navigation/iphone-more.png" alt="The iPhone's More page, listing Engines, Anchor, Passage, Data and Settings" width="200"> |

On an iPad the same bar is a sidebar or a bar on top, and its own button changes between them.

| Sidebar | On top |
| --- | --- |
| <img src="navigation/ipad-side.png" alt="An iPad with the dashboards, Data and Settings in a sidebar" width="440"> | <img src="navigation/ipad-top.png" alt="An iPad with the same places in a bar at the top" width="440"> |

### Android

| One dashboard | Three dashboards | Seven dashboards | More |
| --- | --- | --- | --- |
| <img src="navigation/android-one.png" alt="Android with Home, Data and Settings in the bar" width="200"> | <img src="navigation/android-three.png" alt="Android with Home, Sailing, Electrical, Data and Settings in the bar" width="200"> | <img src="navigation/android-many.png" alt="Android with Home, Sailing, Electrical, Tanks and More in the bar" width="200"> | <img src="navigation/android-more.png" alt="Android's More sheet, listing Engines, Anchor, Passage, Data and Settings" width="200"> |

A tablet has a rail at the side:

<img src="navigation/android-tablet.png" alt="An Android tablet with the dashboards, Data and Settings in a rail" width="700">

## Editing the dashboards

"Edit" in a dashboard's "…" menu changes everything where it shows. The heading is a field with the icon beside it, "+" has a dashboard among the widgets, and a dashboard is dragged to its place in the menu. On a phone one can be dragged out of More.

| Naming, on a phone | Dragging out of More | Without a drag | Full side menu |
| --- | --- | --- | --- |
| <img src="navigation/edit-phone.png" alt="Sailing being edited on a phone, with its icon and name as fields" width="200"> | <img src="navigation/edit-phone-drag.png" alt="Tanks held over Sailing in the bar, with More open" width="200"> | <img src="navigation/edit-phone-menu.png" alt="The menu while editing: Move earlier, Move later and Remove dashboard" width="200"> | <img src="navigation/edit-full.png" alt="Tanks held between Home and Sailing in the full side menu" width="330"> |

### Not chosen: one list

A list of all the dashboards, over the page, has every name, icon, order and removal. It edits them away from where they are, and is one more screen to learn.

| The way in | The list | Moving without a drag |
| --- | --- | --- |
| <img src="navigation/edit-list-phone-menu.png" alt="Tanks on a phone with its menu open: Edit Tanks and Edit dashboards" width="200"> | <img src="navigation/edit-list-phone.png" alt="A list above the bar: Home, Underway, Electrical, Tanks and Engines, then Add a dashboard" width="200"> | <img src="navigation/edit-list-phone-move.png" alt="The same list with Move up and Move down open at the handle of Engines" width="200"> |

| Folded side menu | Full side menu | Upright tablet |
| --- | --- | --- |
| <img src="navigation/edit-list-folded.png" alt="The same list beside a side menu folded to icons" width="330"> | <img src="navigation/edit-list-full.png" alt="The same list beside the full side menu" width="330"> | <img src="navigation/edit-list-rail.png" alt="The same list beside the rail of an upright tablet" width="220"> |

### Not chosen: at its place in the menu

While a dashboard is edited, touching its place in the menu again opens its name, icon, moves and removal, and a plus after the last adds one. On a phone with a full bar the plus is behind More, only the dashboard that is showing can be changed, and an iPhone's own bar can't do it.

| Phone | Adding, on a phone | Full side menu |
| --- | --- | --- |
| <img src="navigation/edit-place-phone.png" alt="A card above the Tanks tab with a name, icons, Move earlier, Move later and Remove dashboard" width="200"> | <img src="navigation/edit-place-phone-more.png" alt="More open while editing, with Engines and Add a dashboard before Data, Plugins and Settings" width="200"> | <img src="navigation/edit-place-full.png" alt="The same card beside Tanks in the full side menu" width="330"> |

## Notifications

It has a place of its own in the menu. Two other places for it are here too, and each is drawn with an alarm and a warning waiting.

### Not chosen: a bell beside each page's buttons

It is in the same corner on every page and every size of screen. An open app gets a slim bar of ours, with Back, the bell and a menu. The bar was chosen, without the bell.

| Phone | Laptop | An open app | An open app on a phone |
| --- | --- | --- | --- |
| <img src="navigation/bell-a-phone-quiet.png" alt="A phone with a red bell and a count of two beside Search" width="180"> | <img src="navigation/bell-a-wide.png" alt="A laptop with a red bell and a count of two beside Search" width="330"> | <img src="navigation/bell-a-app-wide.jpg" alt="KIP on a laptop under a slim bar with Back, its name, the bell and a menu" width="330"> | <img src="navigation/bell-a-app-phone-tabs.jpg" alt="KIP on a phone between the same slim bar and the tabs" width="180"> |

On a phone the tabs could stay under the app. It has the screen under that bar instead, and the other places are in the bar's menu.

| Without the tabs | With the tabs |
| --- | --- |
| <img src="navigation/bell-a-app-phone.jpg" alt="KIP on a phone under the slim bar, filling the rest of the screen" width="200"> | <img src="navigation/bell-a-app-phone-tabs.jpg" alt="KIP on a phone between the slim bar and the tabs" width="200"> |

- **Without:** the app has about 57 px more height. Another dashboard is Back, then its tab.
- **With:** another dashboard is one tap away. The bar and the tabs together take about 105 px from the app.

### A place in the menu

It keeps its place whatever else is there, which costs a phone one dashboard. It is just before Settings on a side menu, where the drawings have it first.

| Phone | Laptop | An open app | An open app on a phone |
| --- | --- | --- | --- |
| <img src="navigation/bell-b-phone.png" alt="A phone with Notifications as the fourth tab, before More" width="180"> | <img src="navigation/bell-b-wide.png" alt="A laptop with Notifications first in the menu" width="330"> | <img src="navigation/bell-b-app-wide.jpg" alt="KIP on a laptop with the bell first in the narrow menu" width="330"> | <img src="navigation/bell-b-app-phone.jpg" alt="KIP on a phone above tabs that include Notifications" width="180"> |

### Not chosen: a line that shows while something waits

Nothing shows until something waits. Then a line with its answers sits above the page, or above a phone's tabs, in place of the message over the page. It never covers an app. Notifications itself stays in the menu, or behind "…".

| Phone | Laptop | An open app | An open app on a phone |
| --- | --- | --- | --- |
| <img src="navigation/bell-c-phone.png" alt="A phone with a red line above the tabs that says Shallow water and 1 more" width="180"> | <img src="navigation/bell-c-wide.png" alt="A laptop with a red line across the top of the page" width="330"> | <img src="navigation/bell-c-app-wide.jpg" alt="KIP on a laptop under the red line" width="330"> | <img src="navigation/bell-c-app-phone.jpg" alt="KIP on a phone above the red line and the tabs" width="180"> |

**Why the menu.** It is where someone looks for the main parts of the app, and it doesn't move when the page changes, as a bell does beside buttons that differ from page to page. On a phone its tab always shows.

What the bar changes for an open app:

- It has a way back on every screen. Today the phone apps show none.
- "Open in new tab" has a menu to live in.
- An alarm still shows over the app, and an app that went full screen still leaves it.

## Account

### It becomes part of Settings

Settings is in the menu for everyone. Its first row is the boat, and the rest belongs to this person and this device. The boat's row opens who is signed in and, for admins, the boat's settings.

| Web, laptop | The boat's row | Web, phone | The boat's row |
| --- | --- | --- | --- |
| <img src="navigation/account-settings-wide.png" alt="Settings on a laptop: Wren, then Preferences, then Help and Standard admin UI" width="300"> | <img src="navigation/account-boat-wide.png" alt="Wren on a laptop: admin with Sign out, then the boat's settings" width="300"> | <img src="navigation/account-settings-phone.png" alt="The same Settings on a phone" width="170"> | <img src="navigation/account-boat-phone.png" alt="The same page for Wren on a phone" width="170"> |

| iPhone | The boat's row | Android | The boat's row |
| --- | --- | --- | --- |
| <img src="navigation/account-settings-iphone.png" alt="Settings on an iPhone: Wren and Boats, then This iPhone, then Privacy policy" width="200"> | <img src="navigation/account-boat-iphone.png" alt="Wren on an iPhone: admin and Sign out, then the boat's settings" width="200"> | <img src="navigation/account-settings-android.png" alt="Settings on Android: Wren and Boats, then This phone, then Privacy policy" width="200"> | <img src="navigation/account-boat-android.png" alt="Wren on Android: admin and Sign out, then the boat's settings" width="200"> |

| What Account holds | Where it goes |
| --- | --- |
| Who is signed in, Sign in and Sign out | The boat's page |
| Request access, Sign in with a password, See the request | The boat's page, on the phones |
| The boat's settings, for admins | The boat's page |
| Restart Signal K | The boat's page, under Server |
| The boats | A row under the boat's row in Settings, on the phones. Home keeps its own way to switch |
| Preferences | A row in Settings |
| Appearance and Alerts | "This iPhone" and "This phone" in Settings |
| Help, Standard admin UI, Privacy policy | The last rows of Settings |

Someone who isn't an admin sees the same Settings. Their boat's page holds who is signed in and Sign out.

### Not chosen: a place for the person

The person's name is at the foot of the side menu, and is a round button beside the bell on a phone. It opens what Account opens today. Settings stays for admins only.

| Laptop | Phone |
| --- | --- |
| <img src="navigation/account-person-wide.png" alt="A laptop with admin at the foot of the menu, and its menu open" width="440"> | <img src="navigation/account-person-phone.png" alt="A phone with a round button for the person beside the bell, and its menu open" width="200"> |

## What it changes beyond the menu

- **[The Home spec](../specs/home.md#moving-between-dashboards).** Tabs, dots and swiping between dashboards go away, since neither phone swipes between places in its menu. Adding, naming, ordering and removing a dashboard are [part of editing one](#editing-the-dashboards). The first dashboard is still headed by the boat's name and called Home.
- **Addresses.** `/settings` is the new first page, for everyone, and its search still finds the boat's settings. The list of the boat's settings, with who is signed in, is at `/settings/server`. It is the page `/settings` is today, and it takes the same `?search=`-style addresses a search result on it has today. Every other address stays: the pages under Settings, a dashboard as `?page=` and its id, `/preferences` and `/notifications`.
- **Five places on a phone.** [iOS](../design/ios.md#moving-around) and [Android](../design/android.md#moving-around) both stop at five, so "…" is the fifth when there are more. Android's "…" is ours to build. On an iPhone it is the system's.
- **Every place always shows.** Settings is there for everyone on all three, where today it is for admins.
- **An open app.** It has a bar of ours, which settles two of the [open questions](../specs/home.md#opening-an-app): "Open in new tab" goes in its menu, and so do the other places on a phone, which has no tabs under the app.
- **The Underway dashboard** in [pull request 112](https://github.com/openwatersio/signalk-ui/pull/112) becomes a place in the menu, reached by its name where a swipe over its chart would pan the chart.
- **Widgets on the phones' Home** in [pull request 107](https://github.com/openwatersio/signalk-ui/pull/107) ends with dashboards swiped inside Home, as dots on an iPhone and tabs on Android. They would be places in each system's bar.
- **Answering alarms on the phones** in [pull request 110](https://github.com/openwatersio/signalk-ui/pull/110) works in the Notifications tab. It keeps that tab.
- **The design guidelines** say the account menu holds actions for the whole server, that Account keeps the other ways in, and that the tab bar shows on every page but an open app. Each line changes to match.

## Decided

- **A tablet has its menu on the left.**
- **An iPad has both,** because the system's bar does both and lets the person choose.
- **An Android tablet has a rail,** since Material has no bar on top.
- **The menu's order is the dashboards, then Data, Plugins, Notifications and Settings.** A line parts the dashboards from the rest where there is room.
- **A phone's bar shows the first three in that order,** then Notifications and "…", when more than five compete.
- **"…" lists what is left in the same order.** It is called More, as both systems call it.
- **A dashboard's place has the dashboard's own icon and name.**
- **The side menu folds with a button at its head,** to the icons it already has on an upright tablet. A screen remembers it.
- **No address stops working.** The one new address is `/settings/server`, the list of the boat's settings.
- **Account's content goes into Settings,** with the boat's settings under the boat's row.
- **A phone has no tabs under an open app.** A chart needs the height, and the other places are in the bar's menu.
- **Dashboards are named, ordered, added and removed where they show,** while one is edited. Home is one of them, and can be named, moved and removed too.
- **Dashboards replace Home's tabs, dots and swiping.** A dashboard has one way in on every screen.
- **Data has no tab of its own on a phone once there are three dashboards.** The first three places show, and Data is behind "…".
- **Notifications is in the menu, and its tab always shows on a phone.**
- **An open app gets a slim bar of ours,** with Back, its name and a menu.
