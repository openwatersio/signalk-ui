# Web guidelines

What a screen has to get right in the web UI, on top of the [design guidelines](README.md) that all three interfaces share. [iOS](ios.md) and [Android](android.md) have a page like this one, and [web patterns that don't suit native](../native/web-patterns.md) lists what could change here so that all three fit.

## Phones and wide screens

- **Settings and lists are one column of rows, however wide the screen.** A wider screen gets wider margins and longer rows, not a second column, so there is one order to read in. Grids are for things picked by their look, such as apps, plugins and photos.
- **Things compared by their shape line up by what they share.** A widget's sizes that don't fit on one row are two to a row, so the narrow ones are over each other and the wide ones beside them, each pair of one height on a line.

## The page bar

- **The bar at the top of a page holds Back, the page's actions and a "…" menu** for everything less common. It stays put while the page scrolls under it, and shows a small title once the large one is gone.
- **The menu holds only what belongs to that page.** A page with nothing to put in it has no menu. Actions for the whole server or app go in Settings, on the boat's page, and aren't worth a menu on a page just to repeat them. When something needs doing, Notifications offers it. The one exception is Settings, where every page's menu also has [the ways out of the UI](README.md#moving-around): Help and, for admins, the standard admin UI.
- **An open app has a slim bar in its place,** with Back, the app's name and a "…" menu. "Reload" and "Open in new tab" are in that menu, and on a phone the main menu's places are too, since the main menu makes room. Notifications is the bell beside it there.
- **On a phone the bar ends with the bell,** and has the boat's name on a dashboard. Every other page has Back.

## The browser's tab

- **Every page names the tab, with its own name first.** The browser's history, tabs and bookmarks then tell pages apart: "Connections · Signal K", or "Freeboard-SK · Signal K" for an open app. The name is the page's heading, and nothing is worded for the tab alone. Where the heading stands for several things at once, the tab has the name of the one that was opened: a dashboard as its tab in Home names it, and a value as its column in Data does. Where many things each have a page with the same heading, the name of the one it belongs to follows the heading, each as its own page shows it, so history tells them apart: "Versions · UDP NMEA0183 Sender · Signal K". A page with nothing to name yet, such as one that is loading or wasn't found, leaves the tab as "Signal K". The frame every page is drawn in sets the name from the heading, and [a test](../../test/titles.ts) opens each address to check.

## Rows and forms

- **A row that opens something shows a chevron,** and no word saying the same. A row with a switch or a button of its own still opens its page, so it has the chevron too, after the control.
- **A field is a row, with its label on the left and its control on the right,** on one line. A control gets a line of its own only when its content needs the width, or on a screen too narrow for both.
- **A switch for a whole section is the first row of its card,** not something beside the section's heading. The heading keeps the full width, so a long one wraps to two lines and not to three beside the switch.
- **A list someone puts in order has one handle on each row.** Dragging the handle moves the row. Pressing it opens a menu with "Move up" and "Move down", for a screen reader or anyone who can't drag, and the up and down arrow keys move the row while the handle has the focus.
- **One choice from a list is a dropdown in a row.** A setting that takes one value from a list of words, such as the colors or a unit preset, is a row with its name and a dropdown, not a list of every option on the page. An option can carry a line under it in the dropdown, such as what it means or what it shows.
- **The save button appears only once something has changed,** and leaves once it is saved. That is the sign that it worked, so it needs no ["Saved" message](README.md#toasts). One that couldn't be saved says so, and the button stays.
- **Nothing typed is lost without asking.** Every page with a save button asks before someone leaves it with changes, and keeps them for that person when their sign-in ends.

## Icons

- **An icon without its word shows its name on hover.** A touch screen has no hover, so the icon has to be clear without it.
