# Web patterns that don't suit native

Building the apps shows which of the web UI's patterns only work on the web. This is the list, with what each app does and what the web could change so that all three fit. None of these changes are made on the web yet. A rule in the [shared](../design/README.md) or [web](../design/web.md) design guidelines belongs here too when it gets in the way of the [iOS](../design/ios.md) or [Android](../design/android.md) guidelines.

Add to it whenever a page is ported and something has to be bent to fit.

## Worth changing on the web

The ones at the top matter most.

| Pattern | Why it fights native | What the apps do | What the web could do |
| --- | --- | --- | --- |
| **Data as columns that scroll sideways** | Sideways belongs to going back on both platforms, and a tablet shows three columns at most | One level at a time | Make each level a page of its own, and treat columns as how a wide screen shows several. [Stage 2](PLAN.md#stages) chooses the layout for all three |
| **One column of rows, however wide the screen** | Both platforms show a list with its details beside it on a tablet. Google's quality list also rejects controls stretched across one, and a name is hard to match to a value at the far edge | A stretched phone page today, and both columns from [stage 2](PLAN.md#stages) | Keep one order to read in, give rows a greatest width, and on a wide screen open a row's page beside the list. The [rule](../design/web.md#phones-and-wide-screens) changes with it |
| **Text that repeats takes the same number of lines,** and is rewritten when it doesn't | People set text to twice its size, and then nothing fits the same lines. Translations do the same | Rows grow, and values move under their titles | Keep the [rule](../design/README.md#repeated-things-match) for text at its normal size, and let a `Row` wrap and stack its value below when it is narrow or the text is large |
| **Raw paths and names,** such as "Mmsi" and `nmea0183-sample-data.II` | They look like a mistake in a native list, where every other row reads as a sentence | The same words as the web | Give abbreviations their capitals in the shared naming rules, and name sources by connection and device. All three get it through the contract cases |
| **Answers as small icons in a list row** | Neither platform forbids a button in a row, but two answers side by side are easy to miss on a moving boat, and a name that shows on hover never shows on a touch screen | The row opens the alarm's own page, which has its answers in words. Swiping the row shows the same buttons | Give a notification a page of its own with its answers in words, as the apps do |
| **Back goes up a level in Data** | Android's Back returns to where you were, which can be somewhere else, and the arrow in its bar does the same | Each place in the menu keeps its own history | Have Back in Data return to the page before, as it does everywhere else |
| **A preview pinned above the form** that configures it | With the keyboard open, large text, or a phone on its side, the preview leaves no room for the form | Nothing yet. An iPhone would show the form in a half-height sheet over the real thing | Let the preview shrink, then scroll away, when the window is short |
| **A sign-in page with only a password** | A phone is used by one person, and typing a password on it is the slow way in | One page after a boat is added: Request access, Sign in with a password, or Continue without signing in | Offer the same three on the sign-in page, with the same words, so a tablet at the helm needs no password either |
| **A bar on every page for a restart** | A phone has the menu, the page's title and perhaps a lost connection's bar already, and there is no slim bar left that a thumb can touch | The first row in Notifications, which counts on its badge on every page | Nothing, unless the bar proves easy to miss there too |
| **No sign of a request that is waiting** | The app can be closed for hours before an admin answers | A row in Notifications that opens the request, where someone can cancel it | Show the browser's own request there too, once the web can send one |
| **Two dropdowns in one row,** such as a preset's unit and its decimal places for each kind of value | A phone's row has room for one control, and at large text not for that | A field for each, named as the web names them for a screen reader: "Speed unit" and "Speed decimal places" | Stack the two under the kind's name when the window is narrow or the text is large |
| **A name asked for after saving,** in a dialog over the page, when a built-in preset is saved as a new one | The form is a sheet on iOS, which doesn't open one sheet over another | "Name" is a field of the form, empty, and saving without one says "Give it a name". A new name alone is enough to save | Ask for the name in the form too, which also lets someone copy a preset before changing it |
| **Copy and Download buttons for what npm said** about an install | Both platforms have one sheet for sending text anywhere, which also copies it and saves it to a file | The system's share button | Nothing. A browser has no such sheet on a computer |
| **An install asked for from the store's list** | The server installs what a plugin's details say it requires, and the list can leave that out, so the question "Install it?" can name nothing while something comes along | The app asks for the details first, and says "Couldn’t install" and sends nothing when they don't answer | Ask for the details before the question, and don't install without them |
| **A More menu on a plugin's page** with Update, Versions, Website and Uninstall | A menu hides what a page is for. Both platforms put a way to another page in a row, and what removes something at the end of the page | Update is the button under the plugin's name, Versions a row, Uninstall a button at the end, and Website a row of About | Nothing on a wide screen. On a narrow one the same rows would serve |
| **Check for updates in a More menu** | Both platforms check again when a list is pulled down | Pulling down Plugins or Updates, and a button on Updates when there are none | Nothing |
| **A checkbox inside a confirmation dialog,** "Also delete its settings and data" when a plugin is uninstalled | Neither platform's alert holds a control | A sheet with the sentence, the switch and the Uninstall button | Nothing |
| **A toast that says a file was imported,** "Imported" and the preset's name | Neither app has a toast | The preset appears in the list. On iOS a screen reader hears the web's words | Keep the toast, which also tells someone the name a preset was given when another had its own |

## Worth settling once for all three

| Pattern | Why it fights native | What the apps do | What to settle |
| --- | --- | --- | --- |
| **Alert, alarm and notification** | Phones already have notifications and alarms of their own, and "Alert" is also the mildest of our levels | "Alerts" for the setting, "Notifications" for the page | One word for what reaches a locked phone. "Alarms" fits, with "Notifications" kept for the page |
| **Web apps at night** | Reddening a white chart gives a bright red one, on the web too | The same red filter over the web view, after asking the page for its dark colors | Tell web apps which look is on. A setting in the address or a value they can read would let a chart draw its own night |
| **Dim text at Night** | Second lines and help are about 3:1 against their background. Both platforms expect 4.5:1 for small text, and their accessibility checks say so | The same token as the web | Lighten the muted Night color, or keep it for text that is large or repeats something. One token changes all three |
| **Web apps with a sign-in of their own,** such as KIP | Signing out of the boat leaves someone signed in there | Signing out clears what the boat's web apps saved, and says so | Ask those apps to use the server's own sign-in, and decide what signing out clears on a shared browser |
| **Finding an app** in a launcher over Home | Both platforms have their own search | Search on Home, over every installed app | Keep the name "Find an app", and treat the launcher as search and not as a place |
| **A bar for a lost connection across the top** | iOS has a place for this above the tab bar, where it doesn't move the page | iOS uses that place. Android uses a bar at the top | Nothing for the connection. Decide whether an alarm on another boat deserves the same bar or a louder one |
| **Components named after how they look:** `Card`, `Disclosure`, `Select`, a toast | Each platform draws them differently, so the name hides what is meant | A grouped list, a row that expands, a menu or a list, a message in place | Describe each by what it's for in [the component table](design-system.md#components): choose one, tell, ask, show more |
| **A sentence of help under a field,** such as "Leave it empty to keep the current one." | A phone's form is a short list, and a sentence under every field doubles its length | Only the line that says what a permission allows, and the reason something can't be changed | Which help a form needs to be filled in, and which only describes the field |
| **Links inside a sentence of help** | Too small to touch, and neither platform's list footer is made for it | Plain text | Give the destination a row of its own |

## Fine as they are

These rules look different on each platform and mean the same, so nothing has to change.

| Rule | On iOS | On Android |
| --- | --- | --- |
| A row that opens something shows a chevron | The same | No chevron, as is usual there |
| One choice from a list is a dropdown in a row | A menu in the row | The row opens a dialog of radio buttons |
| The label on the left and the control on the right | The same | A text field has its label inside, on a line of its own |
| Buttons come after what they decide | Cancel and Save are at the top of a sheet | Close and Save are in the bar |
| A row that opens a page can also have a switch | The switch is on the page, and the row says "Disabled". One row does one thing there | The switch ends the row, after a line that sets it apart |
| A form is on its page, with a bar at the bottom to save it | A sheet with Cancel and Save, which closes once it is saved | A full screen with Close and Save, which closes once it is saved |
| A list is put in order by a handle in each row, which opens a menu with "Move up" and "Move down" | Each row has the list's drag handle, which VoiceOver moves with its own actions | Each row has a drag handle, and "Move up" and "Move down" for a screen reader |
| Removing what a page is about is in its "…" menu | A red button at the end of the sheet, which has no such menu | The same menu, in the bar |
| When something worked, no message says so | The page changes | The same |
| The save button appears once something has changed | It is always there, and can't be touched until then | It is always there |
| Leaving a form with changes asks first | Cancel takes the place of Back while there are changes, and asks | Close and Back both ask |
| A sentence above a form says when its changes take effect | Left out. Notifications has the restart that the save waits for | The same |
| The MMSI can be changed | Shown, and can't be changed. A new one makes the boat another one to the app, which then refuses it | The same |
| Values end the row | The same | A live reading does. A setting's value goes under its title |
| A switch on Home is a drawn toggle, with a round thumb that is dark at Night | The system's `Toggle`: wider, with a long thumb that stays bright at Night. One that is neither on nor off is drawn by us, since the system's can't say it | The system's `Switch` |
| What opens over other content is opaque | Glass, which the system keeps readable | The same as the web |
| More on a phone opens upward from its button, with what comes next in the menu nearest to the button | The system's own More page, from the top down | A sheet, from the top down in the menu's order: the rest of the dashboards, a line, then Data and Settings. A sheet doesn't grow out of the button |
| A dashboard's icon is one of sixteen drawings | The system's symbol with the same meaning, and the web's drawing for the anchor, which it lacks | Material's symbol with the same meaning, and the web's drawing for the engine and the fish, which it lacks |
| Sentence case | The same, though Apple capitalizes most buttons and titles | The same |

## Where iOS and Android differ from each other

Someone who moves from one to the other should find the same things in the same places. These differ for no reason a person could see, so the apps should settle on one.

| What | iOS | Android | Settle on |
| --- | --- | --- | --- |
| **An alarm on another boat** | A quiet line above the tab bar, with a red icon | A solid red bar across the top | The same weight on both: a red line in each platform's own place, with the boat's name first |
| **A boat that needs a sign-in** | A message with a button, then a sheet | The ways in take the place of the page | The ways in at once |
| **An empty page** | An icon over the words | Words alone | The icon on both |
| **An emergency's icon** | A flashing light | A star | One shape by meaning, in the [icon table](design-system.md#icons) |

These differ on purpose: where the menu sits, how to go back, how a page slides in, switches and radio buttons, search as a field or an icon, the switcher beside or in Home's title, and Night's shade of red.

## Where the apps found something better

- **Requesting access** needs no password, works with single sign-on, and an admin can take it back. The web could offer it on a shared tablet.
- **The boat's name is the title of Home,** in all three. With several boats it also says which one is open, so it should never be replaced by "Home".
- **A value can be copied** by holding its row. The web only has the raw data to copy from.
