# iOS guidelines

What a screen has to get right on iPhone and iPad, to check it against before it ships. The [design guidelines](README.md) that all three interfaces share come first. Each rule links to the page it comes from, mostly Apple's Human Interface Guidelines (HIG). [design-system.md](../native/design-system.md) says what each part of the web UI becomes, and [android.md](android.md) is this page for Android.

A rule marked **ours** is our own choice where Apple gives none.

## Check these first

1. It works at the largest accessibility text size, in an iPad window of any width, and with VoiceOver.
2. Everything a swipe, a hold or a drag does can also be done with a visible control.
3. On an iPhone every page has Back and the bell, and a dashboard has the row at the bottom. An iPad's tab bar is there on every page. An open web app has the screen to itself, with the other places in its "…" menu.
4. It uses the system's control, with the system's colors and no background of its own.
5. It stays readable with Reduce Transparency and Increase Contrast on, and at Night.

## iPhone and iPad

- Lay out by the space there is, never by the device or how it is held. Every size has the same features. [HIG](https://developer.apple.com/design/human-interface-guidelines/layout#Size-classes)
- Keep content inside the safe areas and the system's margins, and let backgrounds run under the bars. [HIG](https://developer.apple.com/design/human-interface-guidelines/layout#Guides-and-safe-areas)
- An iPad window can be any size, and gets resized while in use. [HIG](https://developer.apple.com/design/human-interface-guidelines/multitasking#iPadOS)
- Where a list leads to details, a wide window shows both, in two or three columns, with the chosen row still marked. [HIG](https://developer.apple.com/design/human-interface-guidelines/split-views#iPadOS)
- On iPad, prefer a column or a popover over covering the screen. In a narrow window a popover becomes a sheet. [HIG](https://developer.apple.com/design/human-interface-guidelines/popovers#iOS-iPadOS)

## Moving around

- **Ours:** An iPhone has no tab bar. A dashboard has a toolbar at the bottom, with the menu, the dashboard's name and the system's search, and every other place opens over it, as [the main menu](../specs/navigation.md#on-a-phone) says. Dashboards are what people look at every day and their number is theirs to choose, and a tab bar holds five things and puts the rest behind More. Apple advises against [more tabs than fit](https://developer.apple.com/design/human-interface-guidelines/tab-bars#Best-practices).
- On iPad the tab bar only goes places. An action belongs in the toolbar or on the page. [HIG](https://developer.apple.com/design/human-interface-guidelines/tab-bars#Best-practices)
- No tab is ever hidden or disabled. One with nothing in it opens, and says why. [HIG](https://developer.apple.com/design/human-interface-guidelines/tab-bars#Best-practices)
- Five tabs fit in a narrow window of an iPad. With more places than that, the fifth is the system's own More, which lists the rest. [HIG](https://developer.apple.com/design/human-interface-guidelines/tab-bars) **Ours:** the tabs are the dashboards, then Data, Notifications and Settings, as [the main menu](../specs/navigation.md) says. With more than five, Notifications is the fourth, so it never goes into More.
- On iPad the tab bar can turn into a sidebar, and the person chooses with the system's own button. [HIG](https://developer.apple.com/design/human-interface-guidelines/tab-bars#iPadOS)
- **Ours:** Swiping over the name of the dashboard that shows goes to the next one, and touching it lists them all. Swiping over a page does neither, so a chart can be dragged.
- The system's back button always shows, and swiping back always works. A page that can't be left by swiping should have been a sheet. [HIG](https://developer.apple.com/design/human-interface-guidelines/gestures#Custom-gestures) **Ours:** a place opened from the system's More page is the one exception. The system puts a second bar above the place's own there, with Back to the list, so only the list keeps that bar, and the More tab leads back to it.
- A badge on a tab means something needs attention. **Ours:** Notifications has the count of what is waiting, on its tab or on an iPhone's bell. The badge on the app's icon counts unread notifications and nothing else. [HIG](https://developer.apple.com/design/human-interface-guidelines/notifications#Badging)

## Bars and titles

- A title is a word or a short phrase, under about 15 characters. [HIG](https://developer.apple.com/design/human-interface-guidelines/toolbars#Titles)
- Large titles help someone see where they are at the top of a section. [HIG](https://developer.apple.com/design/human-interface-guidelines/toolbars#iOS) **Ours:** the pages an iPad's tab bar opens, the levels of Data and Settings have them, and the rest use the small one.
- One main action, at the trailing end. Three groups of buttons at most, as symbols where the symbol is well known. [HIG](https://developer.apple.com/design/human-interface-guidelines/toolbars#Actions)
- Bars have no background of their own. The system blurs what scrolls under them. [HIG](https://developer.apple.com/design/human-interface-guidelines/toolbars#Best-practices)
- **Ours:** Beside an iPad's places the bar has room for one button and search. Anything more goes in that button's "…" menu, or on the page: a second button would put both in a menu of the system's, one menu inside another.
- **Ours:** An open web app has a slim bar with Back, its name and a "…" menu.
- An action people need often isn't hidden in a "…" menu. [HIG](https://developer.apple.com/design/human-interface-guidelines/pull-down-buttons#Best-practices)

## Lists and settings

- A chevron means the row opens a page. An info button means more about the row itself. [HIG](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables#iOS-iPadOS-visionOS)
- Settings people rarely change go on a settings page in the app. An option that affects one page goes on that page. [HIG](https://developer.apple.com/design/human-interface-guidelines/settings#General-settings)
- Don't ask for what can be found out, and choose defaults that suit most people. [HIG](https://developer.apple.com/design/human-interface-guidelines/settings#Best-practices)
- A swiped row slides aside as a whole, which the system does and an app can't change. So the start of a title goes out of sight, and the end stays. **Ours:** no more than two buttons, so enough of it is left to tell which row it is.
- Swiping a row and holding it offer the same few actions, with the destructive one last. Both are shortcuts to something the page also shows. [HIG](https://developer.apple.com/design/human-interface-guidelines/context-menus#Best-practices)

## Forms

- A new thing, or an edit with something to save, opens in a sheet: Cancel at the leading end, Save at the trailing end. [HIG](https://developer.apple.com/design/human-interface-guidelines/sheets#iOS-iPadOS)
- Swiping the sheet away with unsaved changes asks first. [HIG](https://developer.apple.com/design/human-interface-guidelines/sheets#iOS-iPadOS)
- Each field has a label that stays once it is filled. The placeholder is only an example. [HIG](https://developer.apple.com/design/human-interface-guidelines/text-fields#Best-practices)
- The keyboard fits what is typed, and its return key says what comes next. [HIG](https://developer.apple.com/design/human-interface-guidelines/virtual-keyboards#Best-practices)
- The button that goes on is available once what it needs is there. [HIG](https://developer.apple.com/design/human-interface-guidelines/entering-data#Best-practices)
- What went wrong shows beside the field, with how to fix it. [HIG](https://developer.apple.com/design/human-interface-guidelines/writing#Best-practices)
- User names and passwords are marked as such, so the password manager can fill them in. [Apple](https://developer.apple.com/documentation/security/enabling-password-autofill-on-a-text-input-view)

## Choices

| Choosing | Use | From |
| --- | --- | --- |
| On or off | A switch at the end of its row | [HIG](https://developer.apple.com/design/human-interface-guidelines/toggles#iOS-iPadOS) |
| One of a few | A menu in the row, showing what is chosen | [HIG](https://developer.apple.com/design/human-interface-guidelines/pop-up-buttons#Best-practices) |
| One of many, or options that need explaining | A page of rows with a checkmark | [HIG](https://developer.apple.com/design/human-interface-guidelines/pickers#Best-practices) |
| Two to five views of the same thing | A segmented control | [HIG](https://developer.apple.com/design/human-interface-guidelines/segmented-controls#Best-practices) |

## Asking and telling

- Before something that can't be undone, a confirmation comes from the control that was touched, names what will happen, and offers Cancel. [HIG](https://developer.apple.com/design/human-interface-guidelines/action-sheets#Best-practices)
- An alert is for something important that the person didn't expect and has to deal with now. It never just informs. [HIG](https://developer.apple.com/design/human-interface-guidelines/alerts#Best-practices)
- Buttons say what they do. "OK" and "Yes" don't. [HIG](https://developer.apple.com/design/human-interface-guidelines/alerts#Buttons)
- One sheet at a time. Another only opens once the first has closed. [HIG](https://developer.apple.com/design/human-interface-guidelines/sheets#Best-practices)
- iOS has no toast. When something worked, the page changing is the sign. When it didn't, say so where it happened. [HIG](https://developer.apple.com/design/human-interface-guidelines/feedback#Best-practices)
- An alarm or emergency on the open boat shows in a banner of our own while the app is open, as [design-system.md](../native/design-system.md#alerts) says. **Ours.**
- An empty page says what goes there and offers the next step. [HIG](https://developer.apple.com/design/human-interface-guidelines/writing#Best-practices)
- When the connection drops, what was there stays, with a quiet line saying so. [HIG](https://developer.apple.com/design/human-interface-guidelines/alerts#Best-practices)
- Something always shows at once, even if it's a spinner, and the page can be left while it loads. [HIG](https://developer.apple.com/design/human-interface-guidelines/loading#Best-practices)
- Pulling down to refresh is an extra. The page also keeps itself current. [HIG](https://developer.apple.com/design/human-interface-guidelines/progress-indicators#Refresh-content-controls)

## Touch and text

- Anything to touch is at least 44 by 44 pt, with space around it. [HIG](https://developer.apple.com/design/human-interface-guidelines/buttons#Best-practices)
- Text uses the system's styles, starts at 11 pt and grows to at least twice its size. [HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility#Vision)
- At large sizes, things side by side stack, and rows grow. Nothing important is cut short. [HIG](https://developer.apple.com/design/human-interface-guidelines/typography#Supporting-Dynamic-Type)
- Titles, headings, buttons and menu items use sentence case. **Ours:** Apple capitalizes most of them, and only asks an app to be [consistent](https://developer.apple.com/design/human-interface-guidelines/writing#Best-practices). All three of our interfaces share their wording.

## Accessibility

- Small text has 4.5:1 contrast with what is behind it. Large or bold text has 3:1. In dark colors, aim for 7:1. [HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility#Vision)
- Nothing depends on color alone. An alarm has a shape and a word too. [HIG](https://developer.apple.com/design/human-interface-guidelines/color#Inclusive-color)
- An icon without a word has a label for VoiceOver. [HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility#Speech)
- Every sound has something to see or feel with it. [HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility#Hearing)

## Color and glass

- System colors, used for what they mean. A color never means two things. [HIG](https://developer.apple.com/design/human-interface-guidelines/color#Best-practices)
- Glass is for bars and controls. Content never gets it. [HIG](https://developer.apple.com/design/human-interface-guidelines/materials#Liquid-Glass)
- Only the main action is a tinted piece of glass. [HIG](https://developer.apple.com/design/human-interface-guidelines/color#Liquid-Glass-color)
- Apple advises against an app having its own choice of light and dark. [HIG](https://developer.apple.com/design/human-interface-guidelines/dark-mode#Best-practices) **Ours:** we have one, because the boat can say it is night, and because Night is something iOS doesn't offer. Automatic is the default.

## Motion and touch feedback

- Movement is short, means something, and is never the only sign of it. With Reduce Motion on, things fade in place. [HIG](https://developer.apple.com/design/human-interface-guidelines/motion#Best-practices)
- Haptics are rare, and use the system's patterns for what those mean. [HIG](https://developer.apple.com/design/human-interface-guidelines/playing-haptics#Best-practices)

## Notifications and permissions

- Ask for a permission when someone uses what needs it, with one sentence that says why. [HIG](https://developer.apple.com/design/human-interface-guidelines/privacy#Requesting-permission)
- A screen that explains first has one button, "Continue", and it always leads to the system's question. [HIG](https://developer.apple.com/design/human-interface-guidelines/privacy#Pre-alert-screens-windows-or-views)
- After a no, the app goes on working, says what is missing where it would have been, and offers a button to Settings. **Ours.**
- Time Sensitive is for something happening now or within the hour. Critical needs Apple's approval. [HIG](https://developer.apple.com/design/human-interface-guidelines/managing-notifications#Integrating-with-Focus)
- A notification says what is wrong without the app being opened, and its buttons do something. None of them only opens the app. [HIG](https://developer.apple.com/design/human-interface-guidelines/notifications#Notification-actions)
- **Ours:** Touching a notification opens the page of what it's about, never only the app or a list to look through.
- One notification for each event. [HIG](https://developer.apple.com/design/human-interface-guidelines/notifications#Best-practices) **Ours:** an alarm that nobody answers gets louder, since someone may be asleep.

## Search

- Where someone searches says what is searched, and results come while they type. [HIG](https://developer.apple.com/design/human-interface-guidelines/searching#Best-practices)
- A field above a list filters that list. [HIG](https://developer.apple.com/design/human-interface-guidelines/search-fields#iOS)

## Starting

- The launch screen has no words and no logo, and looks like the first page. [HIG](https://developer.apple.com/design/human-interface-guidelines/launching#Launch-screens)
- The app opens where someone left it. [HIG](https://developer.apple.com/design/human-interface-guidelines/launching#Best-practices)
- **Ours:** The first pages have a title and full-width buttons in the middle of the screen. Request access and Sign in with a password are both `.borderedProminent`, and the way past is a plain link. Each step is pushed, so the system's own Back undoes it. In the sheet for another boat every step can also be closed, at the trailing end where Back has the leading one: Cancel until there is a boat, and Close once there is one, which keeps it. It takes the whole screen for the first boat and is a sheet for another. From the boat's page in Settings and from Notifications, getting in is a sheet.
- The icon comes in default, dark, clear and tinted. [HIG](https://developer.apple.com/design/human-interface-guidelines/app-icons#Appearances)
