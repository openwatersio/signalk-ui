# The design on web, iOS and Android

How each part of the web UI's design becomes native. [look.md](../design/look.md) says what good looks like, and [tokens.json](../../design/tokens.json) holds the values all three share. What a screen has to get right is in the [design guidelines](../design/README.md), with a page each for [iOS](../design/ios.md) and [Android](../design/android.md). The [plan](PLAN.md) covers building the apps, and [web-patterns.md](web-patterns.md) lists what the web could change to suit them better.

## The rule

**Share what it means. Use the platform for how it looks and moves.**

| Shared by all three | Left to each platform |
| --- | --- |
| Where things live and what they're called | The menu, bars, and going back |
| Wording, including errors and empty states | Controls: switches, buttons, menus, dialogs |
| What color means | Neutral colors on iOS, corners, shadows and glass |
| The order of importance on a page | Text sizes, fonts and spacing |
| How values, units and times are written | Motion, haptics and gestures |
| The Night colors | Icons, matched by meaning |

When the two columns disagree, ask what a person would expect who uses that phone every day and has never seen the web UI. Then write the difference in the app's parity list.

Three things follow:

1. **Use the standard control unless it can't do the job.** Then use a standard control styled lightly. A custom one is the last choice and needs a reason in the code.
2. **Never copy the web's imitation of native.** The web draws round floating buttons, a fading top bar and glass because it has none. The apps have the real ones.
3. **No raw values in screens.** A color comes from the theme, a text size from the platform's scale.

## Color

### What the colors mean

Surfaces and text are neutral. Color marks what can be acted on, what is on, and what is wrong. It is never decoration.

| Web token | Meaning | iOS | Android |
| --- | --- | --- | --- |
| `background` | The page | `systemGroupedBackground` | `background`, `surface` |
| `card`, `popover` | What content sits on | `secondarySystemGroupedBackground` | `surfaceContainerLowest`, `Low`, `surfaceContainer`, `High` |
| `foreground` | Text | `label` | `onBackground`, `onSurface` |
| `muted-foreground` | Second lines, and what's off | `secondaryLabel` | `onSurfaceVariant` |
| `muted` | Fields and the chosen row | `tertiarySystemFill` | `surfaceContainerHighest`, `secondaryContainer` |
| `border` | Lines between rows | `separator` | `outlineVariant` |
| `primary` | Act here, or it's on | The app's tint | `primary`, `secondary`, `onSecondaryContainer` |
| `primary-foreground` | Text on that | Chosen by the system | `onPrimary` |
| `destructive` | Wrong, or can't be undone | The token for words, `systemRed` for icons, or a button's destructive role | `error` |
| `destructive-foreground` | Text on `destructive` | Chosen by the system | `onError` |
| `warning` | Needs a look soon | `systemOrange` | Theme extension |
| `logo-ink`, `logo-sail` | The logo only | Asset colors | Theme extension |

**iOS uses the system's neutrals in light and dark.** They are close to the web's (the page is `#F2F2F7` beside the web's `#F2F4F7`), and they adapt to increased contrast and raised surfaces on their own. Only the tint is ours, and red words, because `systemRed` has 3.6:1 contrast on white and small text needs 4.5:1.

**Android uses our colors, not the wallpaper's.** Android can color an app from the wallpaper. Here that could give "on" and "wrong" similar colors, and it would undo Night. The Material roles are filled from our tokens instead.

### Values

[tokens.json](../../design/tokens.json) is the one source, and says why each color is what it is. `npm run tokens` writes the web's CSS from it, and each app's colors from that app's own copy. These are the values, and what the Android roles take.

| Token | Light | Dark | Night |
| --- | --- | --- | --- |
| `background` | `#F2F4F7` | `#0E1216` | `#090000` |
| `card` | `#FFFFFF` | `#1A2026` | `#170403` |
| `foreground` | `#15191F` | `#F1F4F7` | `#DE5A45` |
| `muted-foreground` | `#626B78` | `#98A3B0` | `#A23F30` |
| `border` | `#E6E9EE` | `#2A323A` | `#2E0B08` |
| `muted` | `#E8EBF0` | `#272F37` | `#2A0907` |
| `primary` | `#003399` | `#86A8FF` | `#C9412D` |
| `primary-foreground` | `#FFFFFF` | `#00163F` | `#140000` |
| `destructive` | `#C2331F` | `#FF8A75` | `#F0705A` |
| `destructive-foreground` | `#FFFFFF` | `#3A0800` | `#140000` |
| `logo-ink` | `#003399` | `#2A4BCC` | `#DE5A45` |
| `logo-sail` | `#FFCC00` | `#D1AD45` | `#A23F30` |

On Android:

- **Set every role in all three schemes.** One left out falls back to Material's own purple, which at night is a bright light in the wrong color.
- **`outline` takes `muted-foreground`,** not `border`. It draws the edges of fields and switches, which need 3:1 contrast, and `border` has 1.1 to 1.3:1.
- **`inverseSurface` and `inverseOnSurface`,** used by snackbars, take `foreground` and `card`, except at night. There they take `muted` and `foreground`, so a message doesn't light up the cabin.

### Appearances

| Setting | Web | iOS | Android |
| --- | --- | --- | --- |
| Automatic | The boat decides, then the device | The same rule, then the device's light or dark | The same |
| Light, Dark | Token sets | `preferredColorScheme` | A `ColorScheme` with every role set from the tokens |
| Night | Token set, with pictures reddened | Dark, seen through a red filter | Another `ColorScheme`, set the same way |

The rule for Automatic is in [look.ts](../../src/app/look.ts), and its cases are part of the contract tests. An app opens in the last colors Automatic chose, as the web does, so it never flashes white at night. Both apps launch black, whatever the look, because nothing can read the last colors that early.

### Night

Night protects night vision, so the test is whether anything on the screen is white, blue or bright.

| | iOS | Android |
| --- | --- | --- |
| Pages, rows and text | The system's dark colors through the filter: white becomes the Night `foreground`, and black stays black | The Night scheme |
| Bars | The same filter. A color set on the glass menu's labels is ignored, so nothing less works | The Night scheme |
| Pictures | Grayscale, then multiplied by red | A color matrix |
| Web apps and plugin screens | The same treatment over the web view | The same |
| Not ours to color | Status bar, keyboard, system alerts, share sheet | Status bar icons, keyboard, permission prompts |

- **On iOS, any other color is set for the filter.** `Color(rgb:through:)` gives the color that comes out as the token. Sheets are drawn outside the filter, so each one needs it too. Menus are as well, and can't have it, so at night a sheet takes the place of one.
- **The filter leaves second lines dimmer than the token,** at about 2.3:1 where the web has 3.3:1. Judge both in the dark, on a device.
- **What is in an alarm zone keeps its own color through the filter.** Amber has more green than the filter lets through, so it is set brighter than white, which the screen draws. Pictures of the simulator match the web's; check it on a device.
- **Neither app can color the clock and battery.** They stay white, and an app can only hide them.
- **Confirmations at night use our own sheet on iOS,** because a system alert has white text.
- **For the rest, point to the device's own setting.** iOS can tint the whole screen red with Color Filters, and [nightwatch-ios](https://github.com/openwatersio/nightwatch-ios) shows how to set it up. Appearance links to it.
- **Glass bends what is behind it.** Whether it stays dim enough at night has to be seen on a device. If it doesn't, Night uses solid bars.

### Contrast

Measured from the tokens. Small text needs 4.5:1, and large text and icons need 3:1.

| Pair | Light | Dark | Night |
| --- | --- | --- | --- |
| Text on a card | 17.6 | 14.9 | 5.4 |
| Second line on a card | 5.4 | 6.4 | **3.1** |
| Second line on `muted` | 4.5 | 5.3 | **2.9** |
| `primary` on a card | 10.9 | 7.1 | **4.1** |
| Text on a `primary` button | 10.9 | 7.6 | **4.2** |

The bold ones are too low for small text, on the web too. Night trades some contrast for darkness, but a second line often carries the state. Fix it once in the tokens, after looking at it in the dark, and all three get it.

## Type

The apps use the system font and its named styles, so they follow the reader's text size. Geist stays on the web. Home's widgets are the exception: they use Roboto Flex in all three, so a widget looks the same everywhere. Each phone app names the typeface in `WidgetFont`, with the widths of its characters and the font files beside it. On the web it is `--font-widget` in [theme.css](../../src/styles/theme.css), with the widths in [metrics.ts](../../src/widgets/metrics.ts).

| Use | Web | iOS | Android |
| --- | --- | --- | --- |
| Title of a main page | 26 to 30 px bold | Large navigation title | Large top app bar title |
| Title of a page inside it | The same | Inline title, except the levels of Data | Small top app bar title |
| The same, once scrolled | 18 px semibold | Inline title | The collapsed bar |
| Section heading | 17 px semibold | List section header | `titleSmall`, in `primary` |
| Row title | 16 px medium | `body` | `bodyLarge` |
| Second line | 14 px, muted | `subheadline`, secondary | `bodyMedium`, `onSurfaceVariant` |
| Value at the end of a row | 14 px, muted | `body`, secondary | `bodyMedium`, `onSurfaceVariant` |
| Small label | 11 to 13 px | `footnote`, `caption` | `labelMedium` |
| A widget's name and the labels of its readings | 12 px Roboto Flex medium, muted. A label is a quarter of the main number's size where that is larger | 12 pt Roboto Flex medium, which follows `caption` | 12 sp Roboto Flex medium |
| A widget's unit | The same, and a little under half the size of a main number it is after | 12 pt, as the name | 12 sp, as the name |
| A widget's number | Roboto Flex semibold, at the size [the tile decides](../specs/widgets.md#layout-belongs-to-the-host) | Roboto Flex semibold, as large as the tile allows | The same as iOS |
| One value as the page's subject | 36 px semibold | `largeTitle`, semibold | `displaySmall` |
| Logs and raw data | Monospaced | `.monospaced()` | `FontFamily.Monospace` |

- **Live numbers use digits of equal width,** so they don't jitter: `monospacedDigit()` on iOS, the `tnum` font feature on Android.
- **A heading's lines are about the same length:** `text-wrap-style: balance` on the web, `BalancedText` on iOS, where SwiftUI has no setting for it, and the theme's `LineBreak.Heading` on Android. Titles in the system's own bars break as the system does.
- **An angle to one side has a chevron on that side,** in the number's color and smaller than it, inside the line of text so that it wraps with it. A number that stands alone keeps the room on both sides, so it stays put when the side changes. VoiceOver and TalkBack say "10° port", and so does a value copied on iOS.
- **At large text sizes a row stacks,** with its value under its title. Its buttons and icons stay at the end. Nothing important is cut short with "…". On Android the labels of a tablet's menu grow only as far as they fit whole.

## Space, shape and depth

| | Web | iOS | Android |
| --- | --- | --- | --- |
| Smallest touch target | 44 px | 44 pt | 48 dp |
| Row height | 56 px or more | The list's own | 56 dp or more |
| Widest a form gets | The page's width | The list's own | 480 dp |
| Page margin | 16 px, 32 px on a tablet, and 8% more each side of rows on a wide screen | The list's own | 16 dp, 24 dp on a tablet |
| Between groups | 24 px | The list's own | 24 dp |
| Card corner | 18 px | The list's own | `shapes.large` |
| Button | A pill, 44 px | `.glassProminent`, `.glass` or `.bordered` | `Button`, `FilledTonalButton`, `TextButton` |
| Depth | A faint shadow | None on content, glass on bars | Tone, not shadow |

### Glass

On iOS, glass belongs to what floats over content: bars, the menu, buttons in bars, and sheets. The system adds it. Rows, cards and values are content and never get glass, because translucent text is hard to read in sun and at night.

In the apps Home is the one place with a photo behind it. On the web a photo is behind every page, and blurred where it isn't a dashboard. For Home:

| | Web | iOS | Android |
| --- | --- | --- | --- |
| Menu and bars | Blur drawn in CSS | The system's glass, with nothing added | Solid containers at high opacity. No imitation blur |
| Readings on the photo | Dark glass | `glassEffect` in a container, tinted dark | The same solid containers |
| Words straight on the photo | White with a shadow | The same | The same |
| At night | No photo | No photo | No photo |

With Reduce Transparency on, iOS makes the glass solid. The apps check that Home still reads.

## Layout and moving around

### The main menu

The menu follows [the main menu's spec](../specs/navigation.md): the dashboards someone made on the web, then Data, Notifications and Settings.

| | Phone | Tablet |
| --- | --- | --- |
| **Web** | A bar at the bottom | A strip of icons, or a full list when wide |
| **iOS** | One `NavigationStack` with a toolbar at the bottom: a menu, the dashboard's name, and the system's search | `TabView` with `.sidebarAdaptable` |
| **Android** | A row of ours in the `bottomBar` of a dashboard's `Scaffold`: a `DropdownMenu`, the dashboard's name, which opens a `ModalBottomSheet`, and Material's search | A rail of ours from Material's rail items, so that Notifications and Settings stay at the foot while the rest scrolls |

**A phone on its side has little height.** On Android the menu moves to the side there, as a rail, and titles are small. While someone types, the title bar goes too, so the field stays in view above the keyboard.

**On a phone every place opens over the dashboard,** so there is one way back to it from anywhere, and a page that is left for another is still there under it. Going to a place that is already under the page leads back to it, and what was over it closes. The bell is last in the top bar of every page but Notifications itself. On iOS a page that may hold changes nobody has saved stays open under the next one. On Android a page of the web UI [asks first](../specs/navigation.md#an-open-app), and a form that opens over the page has no bell.

The items are the dashboards, Data, Notifications and Settings, for everyone. The bar of a narrow window on an iPad holds five: with more places, the fourth is Notifications and the fifth is More, which has the rest. Notifications holds the boat's alarms, so its tab is always in sight, with a badge. Plugins is for admins, after Data.

**Settings starts with the boat, then this device.** The first row is the boat that is open, with who is signed in under its name, and it leads to [the boat's page](#the-boats-page). Boats is the list of them. Appearance and Alerts are under "This iPhone" or "This phone", which names a tablet the same way. The privacy policy is last. It leaves the app, so it opens in the browser.

### The boat's page

Its title is the boat's name. It holds what belongs to the boat, in the order of [the spec](../specs/navigation.md#the-boats-page).

**Who is signed in comes first,** with Sign out. Someone who isn't signed in has Request access and Sign in with a password there, or See the request while one is waiting.

**Preferred units sits with the boat,** because the boat keeps the choice and every device follows it. The row says which units someone sees, and leads to a page with each choice and a few of its units under it. For someone who can't choose, the row still says which units they see and leads nowhere. That is how both systems show something that is only there to read, so there is no line that explains it.

**An admin has the boat's settings under that,** in the groups and with the names the web has. Each row opens that page of the web UI inside the app, already signed in, since someone who was approved as a device has no password to give a browser. A page of the apps' own takes over its row when it exists. The list is in [the contract](../../test/contract/settings.json), so an app that follows a newer web UI fails its tests until its list is the same.

**Signal K's version and Restart Signal K are the first rows under Server.** The version says whether there is an update, and opens the page that installs it. Restart asks first, with the same question as in Notifications. It can't be touched while Signal K says something is being installed, or while the boat is out of reach. With security disabled it isn't there, because Signal K can't restart itself then.

**Without the web UI,** or with it disabled, one row opens the standard admin UI in place of the groups.

**A page from the boat is told whether the app is light or dark.** The app can be set apart from the device, and a page that asks gets the app's answer. Night counts as dark.

An open web app has the screen under a bar with Back, its name and a "…" menu, on a phone and a tablet. The main menu makes room, and its other places are in that menu. A page of the web UI keeps the main menu. [The menu's spec](../specs/navigation.md#an-open-app) has what is in the bar. Such a page ends where the menu begins, so nothing of it is covered, except that the keyboard covers the menu. An alarm shows in a line at the foot of a phone’s screen, and at the top where Android has the menu at the side. An app that fills the screen covers the bar until it leaves, and never the alarm.

**Going to another page and back** finds an open web app as it was on iOS. On Android it loads again, as it does on the web.

Search on a phone finds the dashboards and the apps, and becomes the search for the whole app that [structure.md](../structure.md#search) describes.

### Servers

The web UI belongs to one server. The apps hold several, so this part has no web design to follow.

| | iOS | Android |
| --- | --- | --- |
| Which boat is open | Its name, as the title of Home | The same |
| Switching | A button beside the title of Home, with a `Menu` of the boats and "Boats", or Boats in Settings | Touch the title of Home, for a bottom sheet with the same, or Boats in Settings |
| The list | A `List` with the name and one line of status, and the address when two have the same name. Rename and remove are in a menu at the end of the row, and behind a swipe | `ListItem`s, with remove in a menu |
| Adding one | A sheet with the names of the boats nearby, and a link to enter an address | A full screen, the same |
| Getting in | Request access and Sign in with a password as equals, and a link to continue without signing in, on one page after adding. Back forgets the boat just added | The same |
| An alarm on any boat | The boat's name and its most urgent alarm, on every page but the list in Notifications, which has the open boat's own. It is a red line above the row at the bottom of an iPhone, or in the slot of an iPad's tab bar. It opens the alarm, with how many more there are and a button that closes it | The same, in a red line at the foot of a phone's page, or a bar above a tablet's |

With one server saved, nothing mentions switching. First run is the same as adding a boat, with a page before it that says to join the boat's Wi-Fi. A link to the demo is on every page that looks for a boat, on the first run and later, and puts the demo in the list when it isn't there. The demo is a saved server like the others, except that it connects only while it is open and never alerts the phone.

iOS has no menu on a large title, and one drawn by hand is missing from VoiceOver. So the button beside it is the system's own.

**A boat that can't be shown says why, in place of its pages.** Signing in, a certificate to decide about, or another boat at the address take the place of Home, Data and Notifications. The menu stays, so another boat is never out of reach.

**A web app whose boat is out of reach says so.** On iOS that is after 20 seconds without a connection, with a button to try again, and the app opens by itself once the boat is back. Reload and Try again look for the boat first while it's out of reach, on both, so the sign-in never goes to another boat at the same address. After a form was sent, Reload leads back to the form, so nothing is sent twice. While a page of the web UI has unsaved settings, Reload asks first. When the boat is away just then, iOS takes no more changes until the page is there again, and Android asks again once the boat is back.

**A web app's files go through the system's own screens.** The apps have no list of downloads and no file browser of their own, and ask for no permission to read files.

| | iOS | Android |
| --- | --- | --- |
| Saving one | The share sheet, once the file has arrived. It saves to Files or Photos, or hands the file to another app | The system's screen for choosing a place. The file goes there once all of it has arrived |
| While it's on its way | A spinner beside the "…" menu | The line under the title, as for a page |
| Once it's there | The sheet shows it | "Saved" and the name someone gave it |
| When it fails | "Couldn’t save the file" in an alert | The same in a snackbar. Half of a new file is deleted where the place allows it, and one it was to replace is left alone until all of the new one is here |
| Choosing one | The system's menu: Photos, the camera or Files | The system's file chooser. For pictures or videos, the system's sheet offers the camera beside its photo picker, and a web app that asks for the camera itself opens it, unless it takes either |

**Choosing a file doesn't cost someone their page.** Android's chooser is another app, and Android takes the network from the one behind it after a few seconds. A web app keeps its page and its sign-in through that. It loads again only when the device changed networks meanwhile, or when the boat isn't found again. Its sign-in is gone by then too.

**A web app can fill the screen,** with a video or anything else, as in the platform's own browser. The system says how to leave: a swipe down or its close button on iOS, and Back on Android. Turning the device keeps the page.

**Full screen never hides an alarm.** On Android the alarm's bar or line stays beside it. On iOS the system covers the whole window, so a new alarm or touching a notification ends it, and it ends as soon as it begins until the alarm is answered or its line is closed. The system's own video player ends with it, but can still be opened while an alarm shows. Our Night colors don't reach that window either, so at Night iOS doesn't offer it. A page that was opened at Night gets it by day once it is loaded again.

**A new tab opens over the page on iOS,** and Back returns to the page as it was, so a chart's help doesn't cost someone the chart. The two pages can talk to each other as in a browser. A tab that turns out to hold only a file closes at once, and the file comes to the page under it. Android opens it in the same place, and Back loads the page again.

**What leads elsewhere opens there,** in the browser, or in the app for an email address or a phone number. On Android a page can't start a message or a call without a touch, and iOS doesn't tell a touch from a link the page follows itself. Coming back finds the page as it was, on Android in the same way as after choosing a file.

**A file waits for an alarm on iOS.** The share sheet opens once the alarm is answered or its line is closed. An alarm closes a sheet that is open, with whatever someone chose on it, and the sheet comes back afterwards. A file also outlasts its page: one that arrives after someone left is offered in the next web app they open on that boat, until the app is closed. It belongs to the sign-in that fetched it, and goes when that changes. On an iPad it opens in the window that asked, or in another one with a web app of that boat when that window isn't in front.

**A page's questions are the system's dialogs,** with the page's words and OK and Cancel. On iOS no question covers an alarm, the app's own about unsaved settings included, so a new one closes the question, and a page can ask nothing until the alarm is answered or its line is closed, while a tab covers it, or while another page of the app is open. Each counts as Cancel.

**A page that wasn't made for a phone is shown whole,** as a browser shows it, and two fingers zoom in.

**A web app can have the device's location only on https,** which few boats use. On iOS someone then has to allow it, and on Android the app has no permission for it.

**A web app can't print,** on either.

**A web app can't watch or listen.** It can be given a picture or a video that someone takes for it. Asking for the camera or microphone itself is refused on both.

### Pages

| Web | iOS | Android |
| --- | --- | --- |
| `Page`: a large title that scrolls away under a bar | `NavigationStack`, a large title and `.toolbar` | `Scaffold` with `LargeFlexibleTopAppBar`, and `TopAppBar` on inner pages and in short windows |
| Back, as a round button | The system's back button and swipe | The bar's back arrow, and predictive back |
| Actions, such as Add | A toolbar button. The main one is `.glassProminent` | The main one is a floating action button, the rest are icons in the bar. A short list in settings ends with an "Add" row instead |
| "…" More menu | `Menu` in the toolbar | `DropdownMenu` in the bar |
| Data's columns side by side | One level at a time in a `NavigationStack`. The tablet layout is [not settled](PLAN.md#stages) | One level at a time. The same |
| Cards in two or more columns on a wide screen | One list, with the detail beside it | The same |

The last row is a real difference. The web lays plugins out in a grid of cards on a tablet. A list with its detail beside it is what tablets do, and it saves going back and forth.

### Editing

| | Web | iOS | Android |
| --- | --- | --- | --- |
| A single switch or choice | Saves at once. If it fails, a toast says why | Saves at once. If it fails, the old choice is marked again and the one touched says why, under its name | The same as iOS |
| A switch on Home | Moves at once, fainter until the boat reports the change. If it fails, it goes back and a toast says why | The same with the system's switch. If it fails, a message says so, with the server's reason where it gives one | The same, with Material's switch |
| A form | On the page, with a bar at the bottom while something is unsaved | A sheet with Cancel and Save at the top | A full screen with Close and Save in the bar |
| Something to answer, with choices, such as an access request | One group in the list, with the choices and then the buttons, and no lines inside it | A row that opens its own page: a `Picker` for each choice, then the yes in `.borderedProminent` and the no in `.bordered` under it | A row that opens its own page: an exposed dropdown menu for each choice, then a `Button` for the yes and a `FilledTonalButton` for the no |
| A single name, such as renaming a boat | A dialog | A sheet at half height | A dialog |
| Leaving with changes | Asks | Swiping the sheet away asks | Going back asks |
| Reading, then doing something small | A popover | A sheet on a phone, a popover on a tablet | A bottom sheet, or a menu |

A sheet keeps iOS's swipe back intact, which a page that has to stop someone leaving can't.

## Alerts

The five levels are the web's. Each platform already has its own idea of urgency, so a level maps to that.

| Level | iOS | Android |
| --- | --- | --- |
| **Listed** | Only in the app | Only in the app |
| **Shown** | `.active`: a banner and a soft sound, or none when the sound is off or silenced | Default importance, silent when the sound is off or silenced |
| **Asking** | `.timeSensitive`: gets through Focus | High importance: pops up |
| **Sounding** | `.critical`: sounds through silent and Focus | An alarm channel that uses the alarm volume |
| **Reaching out** | Critical, repeated | The same, repeated, over the lock screen where allowed |

- **Title, then what's wrong, then the boat.** "Anchor dragging", "42 m from the anchor, limit 30 m", "Aurora". The boat's name shows only with more than one server.
- **Touching an alert opens that alarm's page.** The page has what's wrong, the value as it is now, how long it has lasted, and its answers in words: a full-width Acknowledge, with Silence under it. Once it is acknowledged, Clear is where Acknowledge was, where Signal K allows it. A heading for several, or an alert about a lost connection, opens Notifications.
- **An alarm has two answers, both for everyone.** Acknowledge says that someone has seen it. Silence stops its sound on every device, and it stays in view as "Alarm · silenced" until someone acknowledges it or it ends. Both go to Signal K, and the phone keeps no timer or state of its own. Silence has a bell with a slash.
- **Silence is there only while it does something.** Signal K refuses to silence an emergency, and an alert only chimes once, so each has only Acknowledge. So does one that is already silenced.
- **The answers are in three places:** the alarm's page, a swipe on its row in Notifications, and Android's full-screen alarm. A swipe only shows the buttons and never sends an answer by itself. Clear is the exception: a long swipe clears a notification that was acknowledged, since it can't be a touch meant for something else. On Android that is a swipe that ends past half the row when the one finger lifts, and where large text puts the buttons under the words a swipe only shows them. On an iPhone it is the full swipe of any list. If an answer doesn't reach the boat, the reason shows beside the buttons, which stay. The full-screen alarm shows over a locked phone, so whoever holds it can answer without unlocking it.
- **A problem with a plugin that can be dismissed has a page too,** laid out as an alarm's: what is wrong, a link to the web UI's page for it, and Dismiss at the bottom. A swipe on its row does the same.
- **Volume down quiets one phone.** Android does it for any alert that is sounding, locked or not, and leaves the volume as it was. The app doesn't hear of it, so the alert can sound again when it gets louder, when its words change, or when its turn comes after another. On the full-screen alarm the app does get the key, and there it's the same as Stop the sound here: the phone stays quiet until the boat raises the level. On an iPhone an alert's sound plays once and is over in a moment, so there's nothing to stop, and iOS doesn't tell an app about the key.
- **Someone who isn't signed in is only told.** They have nothing to answer, so an alarm is one notification at the level Shown. It doesn't repeat, get louder or fill the screen, and it sounds again only when the boat raises the level. That goes for an emergency too. Touching it opens the value it's about. A phone that lost its sign-in without anyone signing out keeps its alarms, since someone counts on them.
- **Notifications group by boat,** and one that is answered or over disappears from every device. On Android the group has a silent heading with the boat's name. Without one Android adds its own, with a sound.
- **On Android, the most urgent keeps the sound.** Android plays one of an app's sounds at a time, so the next would end it. A less urgent alert that comes in the first 30 seconds of an alarm goes up silently, and can sound if it is still up when the alarm ends. An emergency sounds until someone answers it or stops it on the phone. Others break into it for about a second, at most every 10 seconds, since opening the shade ends its sound without telling the app. Android also takes only so many alerts from one app, so the least urgent make way. On an iPhone the system decides what plays when several come together.
- **The sounds are the web's patterns,** rendered to files, since both platforms play an alert's sound from a file.
- **Critical alerts are asked for on their own screen,** after the first server is added, with what they will do. A volume and a test button sit beside the switch.
- **While the app is open** it shows the web's banner and full-screen alarm in place of the system's notification.
- **At night,** the lock screen belongs to the system and can be bright. The app's own alarm screen uses the Night colors.

A Live Activity and a Live Update show the same three things: the state in a word, one large value, and its limit. Green, amber and red never carry the state alone.

## Components

| Web | iOS | Android |
| --- | --- | --- |
| `Card` with `Row` | `List` in the `.insetGrouped` style | `SegmentedListItem` |
| `Section` | `Section` with a header and footer | A heading and a group |
| `Row` that leads somewhere | `NavigationLink`, `LabeledContent` | `ListItem` with `onClick`. No chevron, as is usual there |
| `Row` that leaves the app | `Link` with an arrow | `ListItem` with the open-in-new icon |
| `Option` | `Picker` in the `.inline` style, on a page of its own | `ListItem` with a radio button, in a dialog or on a page of its own |
| `Button`, default | `.borderedProminent` | `Button` |
| `Button`, secondary | `.bordered` | `FilledTonalButton` |
| `Button`, ghost | `.borderless` | `TextButton` |
| `Button`, raised | A plain toolbar item, which gets glass | `IconButton` |
| `Button`, destructive | `role: .destructive` | `TextButton` in the error color |
| `Switch` | `Toggle` | `Switch` |
| `Checkbox` | `Toggle` in a list | `Checkbox` |
| `Select` | `Picker` in the `.menu` style, or a pushed list when long | In settings, a row with the choice under its title, which opens a dialog of radio buttons. `ExposedDropdownMenuBox` in a form |
| `Input`, `Textarea` | One row: the name at the leading end in `LabeledContent` and a plain `TextField` at the trailing end, as in the system's Settings. An empty field shows its name again as its placeholder. Help goes under the name, and what is wrong goes under both, in the same row. `axis: .vertical` for long text | `OutlinedTextField` |
| `SearchField` | `.searchable` | `SearchBar` |
| The source filter, shown as a chip | A search token | `InputChip` |
| `DropdownMenu` | `Menu`, `.contextMenu` | `DropdownMenu` |
| `Confirm` | `.confirmationDialog` with a message, on the control that was touched. `.alert` is for what someone didn't start | `AlertDialog` |
| `Disclosure` | `DisclosureGroup` | A `ListItem` that expands |
| `Message` | `ContentUnavailableView` | A centered column. Material has none |
| `Loading`, `Spinner` | `ProgressView` | `CircularProgressIndicator` |
| `Loaded` with "Try again" | The same, plus `.refreshable` | The same, plus `PullToRefreshBox` |
| Something that worked | No message. The page changes, with a haptic | No message. The page changes |
| A toast that says it failed | In place, beside what failed. `.alert` when it can't wait | The same. `Snackbar` with an action when there is no such place |
| `ConnectionNotice` | A line at the foot of the page on an iPhone, and `tabViewBottomAccessory`, the tab bar's own slot, on an iPad | The same on a phone, and a bar above the content on a tablet |
| `RestartBar` | The first row of the Signal K section in Notifications, which counts on the badge | The same |
| `PluginIcon` | An image clipped to a rounded square, on a white tile. One without a picture has its category's icon | The same |
| The filter beside a search field | A `Menu` in the bar, with the filter icon. At night a sheet takes its place | |
| A chip beside the title, such as how many updates there are | The first row of the list | |
| `LogLines` | A monospaced list that follows the end | `LazyColumn`, the same |
| `Readme` | The web UI's `/ui/#/plugins/<package>/readme` in a web view, which shows the README and nothing around it. Versions up to 0.3.1 show Home there | The same |
| Home's grid | A `Layout` of our own, in four columns on every phone, where the web has three on a narrow one, and rows as tall as the web's. Hold to edit, and it wiggles | The same. Hold to edit, and the tile lifts |
| A widget in an alarm zone | The number in the zone's color, with its [level's icon](#icons) beside the name | The same |
| A widget's parts | Our own drawing, from the web's definitions, with the system's `Toggle` for a switch | The same, with Material's `Switch` |
| The launcher | `.searchable` on Home | A full-screen `SearchBar` |

Everything a drag does also has a menu item and an accessibility action, as on the web.

A control is the system's own, as it comes. Nothing is drawn around or behind it to make it look like a field or a button. A row stacks only where the system stacks it, at large text sizes. An empty field is never blank: its placeholder repeats its name, so the row shows where to type without new words.

Material's `LoadingIndicator` is still experimental in 1.5, so Android uses the standard spinner.

### Plugin settings forms

The web's rules for turning a schema into a form carry over as they are: single settings are rows, groups are sections, and more than six groups start closed. A search box appears past 20 settings. The controls are the native ones above. Rules and limits are shared through the contract cases, not reinvented.

## Icons

Icons match by meaning, not by shape. iOS uses SF Symbols, which scale with text. Android uses Material Symbols, rounded.

| Meaning | Web, Lucide | iOS, SF Symbols | Android, Material Symbols |
| --- | --- | --- | --- |
| Home | `House` | `house` | `home` |
| Data | `Database` | `cylinder.split.1x2` | `database` |
| Plugins | `Puzzle` | `puzzlepiece.extension` | `extension` |
| Notifications | `Bell` | `bell` | `notifications` |
| Who is signed in | `User` | None | `account_circle` |
| Settings | `Settings` | `gearshape` | `settings` |
| More | `Ellipsis` | `ellipsis` | `more_vert` |
| Add | `Plus` | `plus` | `add` |
| Search | `Search` | `magnifyingglass` | `search` |
| Filter | `ListFilter` | `line.3.horizontal.decrease` | `filter_list` |
| Remove | `Trash2` | `trash` | `delete` |
| Units | None | None | `straighten` |
| Restart | `RotateCw` | `arrow.clockwise` | `refresh` |
| Put in order | `GripVertical` | The list's own handle | `drag_handle` |
| Update | `CircleArrowUp` | `arrow.up.circle` | `upgrade` |
| Help | `CircleHelp` | `questionmark.circle` | `help` |
| To port, to starboard | `ChevronLeft`, `ChevronRight` | `chevron.left`, `chevron.right` | `chevron_left`, `chevron_right`, bold |
| Navigation data | `Compass` | `location.north.line` | `explore` |
| Environment | `CloudSun` | `cloud.sun` | `partly_cloudy_day` |
| Electrical | `Zap` | `bolt` | `bolt` |
| Tanks | `Fuel` | `fuelpump` | `local_gas_station` |
| Boat | `Sailboat` | `sailboat` | `sailing` |
| A plugin's category: charts, anchoring, AIS, weather, instruments | `Map`, `Anchor`, `Radar`, `CloudSun`, `Gauge` | `map`, Lucide's drawing, `dot.radiowaves.left.and.right`, `cloud.sun`, `gauge.with.needle` | |
| A plugin's category: sailing, power, logbook, alerts, connections | `Sailboat`, `BatteryCharging`, `NotebookText`, `BellRing`, `Cable` | `sailboat`, `battery.100percent.bolt`, `book.pages`, `bell.and.waves.left.and.right`, `cable.connector` | |
| A plugin with a problem | `TriangleAlert` | `exclamationmark.triangle` | |
| A dashboard without an icon | `LayoutDashboard` | `square.grid.2x2` | `dashboard` |
| A dashboard's wind, map, gauge, battery, droplet | `Wind`, `Map`, `Gauge`, `BatteryMedium`, `Droplet` | `wind`, `map`, `gauge.with.needle`, `battery.50percent`, `drop` | `air`, `map`, `speed`, `battery_4_bar`, `water_drop` |
| A dashboard's engine, thermometer, cloud | `Cog`, `Thermometer`, `Cloud` | `engine.combustion`, `thermometer.medium`, `cloud` | Lucide's drawing, `device_thermostat`, `cloud` |
| A dashboard's lightbulb, fish, wrench, star | `Lightbulb`, `Fish`, `Wrench`, `Star` | `lightbulb`, `fish`, `wrench`, `star` | `lightbulb`, Lucide's drawing, `build`, `star` |
| A dashboard's anchor | `Anchor` | Lucide's drawing | `anchor` |

Something with no good match, such as a ship's wheel, uses Lucide's drawing as a custom symbol. The names are checked against each library when the icon goes in.

The app icon comes from Signal K's logo, in layers so that both platforms can tint it.

## Motion and touch

- **Use the system's transitions.** The web's fades and slides are not copied.
- **Live values change without animation.** Movement should mean something happened.
- **Reduced motion** stops the wiggle and the photo's fade, as on the web.
- **Haptics** confirm picking an app up, a switch, and a finished save. Never a live value.

## Words

Wording is shared, exactly. These are the exceptions:

| | Web | iOS | Android |
| --- | --- | --- | --- |
| Leaving a form | "Cancel" | "Cancel" | Close icon |
| Where permission is given | Not needed | "Settings > Apps" | "App info > Permissions" |
| This app | "this page" | "this app" | "this app" |

## When the web's design changes

| The change | What happens in the apps |
| --- | --- |
| A color's value | The tokens are generated again, and contrast is checked |
| A new color or a new meaning | A row in [Color](#color) first, then the apps |
| A new component | A row in [Components](#components) first, then the apps |
| A new page | A row in each parity list, using what's already here |
| Spacing, corners, fonts, shadows, motion | Usually nothing. The platform decides those |
| Wording | The same words in both apps |

A design that this page doesn't answer is a question for a person, not something the loop settles by itself.
