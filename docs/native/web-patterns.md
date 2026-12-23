# Web patterns that don't suit native

Building the apps shows which of the web UI's patterns only work on the web. This is the list, with what each app does and what the web could change so that all three fit. None of these changes are made on the web yet. The ones at the top matter most.

Add to it whenever a page is ported and something has to be bent to fit.

## Worth changing on the web

| Pattern | Why it fights native | What the apps do | What the web could do |
| --- | --- | --- | --- |
| **Data as columns that scroll sideways** | Sideways belongs to going back on both platforms, and a tablet shows three columns at most | One level at a time | Make each level a page of its own, and treat columns as how a wide screen shows several. [Stage 2](PLAN.md#stages) chooses the layout for all three |
| **Account as a pop-up menu** in the main menu | A tab has to lead somewhere, and phones have no menu that hangs off one | A page: who is signed in, the boats, Appearance, Alerts | Make Account a page. It has eight things in it already, and Preferences and Settings hang off it |
| **Raw paths and names,** such as "Mmsi" and `nmea0183-sample-data.II` | They look like a mistake in a native list, where every other row reads as a sentence | The same words as the web | Give abbreviations their capitals in the shared naming rules, and name sources by connection and device. All three get it through the contract cases |
| **Row titles cut short with "…"** | Both platforms let people make text much larger, and expect rows to grow | The value moves under the title when there isn't room | Let a `Row` wrap, and stack its value below when it is narrow |
| **Answers as small icons in a list row** | A row does one thing when touched, and Silence beside Acknowledge is easy to miss on a moving boat | The row opens what it's about. Answering comes in stage 3 | Put the answers, in words, on the notification's own page. Swiping a row can be the quick way |
| **Back goes up a level** | Android's Back returns to where you were, which can be somewhere else | Each place in the menu keeps its own history | Tell "up" from "back": the button goes up, and the browser's Back goes back |

## Worth settling once for all three

| Pattern | Why it fights native | What the apps do | What to settle |
| --- | --- | --- | --- |
| **Web apps at night** | Reddening a white chart gives a bright red one, on the web too | The same red filter over the web view, after asking the page for its dark colors | Tell web apps which look is on. A setting in the address or a value they can read would let a chart draw its own night |
| **Dim text at Night** | Second lines and help are about 3:1 against their background. Both platforms expect 4.5:1 for small text, and their accessibility checks say so | The same token as the web | Lighten the muted Night color, or keep it for text that is large or repeats something. One token changes all three |
| **Web apps with a sign-in of their own,** such as KIP | Signing out of the boat leaves someone signed in there | Signing out clears what the boat's web apps saved, and says so | Ask those apps to use the server's own sign-in, and decide what signing out clears on a shared browser |
| **Finding an app** in a launcher over Home | Both platforms have their own search | Search on Home, over every installed app | Keep the name "Find an app", and treat the launcher as search and not as a place |
| **A bar for a lost connection across the top** | iOS has a place for this above the tab bar, where it doesn't move the page | iOS uses that place. Android uses a bar at the top | Nothing for the connection. Decide whether an alarm on another boat deserves the same bar or a louder one |
| **Components named after how they look:** `Card`, `Disclosure`, `Select`, a toast | Each platform draws them differently, so the name hides what is meant | A grouped list, a row that expands, a menu or a list, a message in place | Describe each by what it's for in [the component table](design-system.md#components): choose one, tell, ask, show more |
| **Links inside a sentence of help** | Too small to touch, and neither platform's list footer is made for it | Plain text | Give the destination a row of its own |

## Where the apps found something better

- **Asking for access** needs no password, works with single sign-on, and an admin can take it back. The web could offer it on a shared tablet.
- **The boat's name is the title of Home,** in all three. With several boats it also says which one is open, so it should never be replaced by "Home".
- **A value can be copied** by holding its row. The web only has the raw data to copy from.
