# Android guidelines

What a screen has to get right on Android phones and tablets, to check it against before it ships. The [design guidelines](README.md) that all three interfaces share come first. Each rule links to the page it comes from: Android's design guides, Material 3, Google's quality lists, or the guidelines for Android's own settings. [design-system.md](../native/design-system.md) says what each part of the web UI becomes, and [ios.md](ios.md) is this page for iOS.

A rule marked **ours** is our own choice where Google gives none.

## Check these first

1. It works at twice the normal text size, turned on its side, in a window of any width, and with TalkBack.
2. On a tablet, nothing is a stretched phone page.
3. Back does what someone expects, by gesture and by button.
4. It uses Material's control, with colors from the theme.
5. It is readable in light, dark and Night, behind both kinds of system navigation.

## Phones and tablets

- Lay out by the window's width: under 600 dp is a phone, 600 to 839 dp is medium, and 840 dp or more is a tablet with room for two panes. [Material](https://m3.material.io/foundations/layout/breakpoints/overview)
- From 840 dp, a list shows its details beside it, with the chosen row marked and no back arrow on the details. [Material](https://m3.material.io/foundations/layout/canonical-layouts/list-detail)
- Margins are 16 dp on a phone, and 24 dp from 600 dp. [Material](https://m3.material.io/foundations/layout/breakpoints/medium)
- Buttons, fields, dialogs and sheets don't stretch across a tablet. [Quality LS-U2](https://developer.android.com/docs/quality-guidelines/large-screen-app-quality) **Ours:** a form is at most 480 dp wide, and lines up with the title.
- Lines of text are 45 to 75 characters. [Quality](https://developer.android.com/docs/quality-guidelines/core-app-quality#Line_Length)
- Turning, folding or resizing loses nothing: not the page, not the place in a list, not what was typed. [Quality LS-C1](https://developer.android.com/docs/quality-guidelines/large-screen-app-quality)
- When the window is short, such as a phone on its side, the title is small and the menu moves to the side. **Ours.**

## Moving around

- **Ours:** A phone has no navigation bar. A dashboard has a row at the bottom with the menu, its name and search, and every other place opens over it, as [the main menu](../specs/navigation.md#on-a-phone) says. Dashboards are what people look at every day and their number is theirs to choose, and a navigation bar is for [three to five places](https://m3.material.io/components/navigation-bar/guidelines).
- **Ours:** In a tablet's rail the places are the dashboards, then Data, Notifications and Settings. Each has one or two words, except for a dashboard, whose name is its owner's.
- A rail and a bar at the bottom are never both there. [Material](https://m3.material.io/components/navigation-rail/guidelines) **Ours:** in the rail the dashboards and Data scroll by themselves, with Notifications and Settings always in sight at the foot.
- The open place has a filled icon, and the others are outlined. [Material](https://m3.material.io/components/navigation-bar/guidelines)
- Touching the open place again scrolls to the top. [Material](https://m3.material.io/components/navigation-bar/guidelines) **Ours:** it also goes back to that place's first page.
- Home is the start. Back from another place returns there, and Back on Home leaves the app. [Android](https://developer.android.com/guide/navigation/principles#fixed_start_destination)
- Inside the app, the arrow in the bar and the Back gesture lead to the same page. Only Back can leave the app, so Home has no arrow. [Android](https://developer.android.com/guide/navigation/principles) **Ours:** in an open web app, Back goes through its own pages first, and the arrow closes it.
- On a tablet each place keeps its own history. [Android](https://developer.android.com/guide/navigation/backstack/multi-back-stacks) **Ours:** on a phone a place opens over the page that shows, and Back closes it. The dashboards share one, so going to another dashboard closes what was open on the last, and Back from any of them leads to the first.
- **Ours:** Swiping over the name of the dashboard that shows goes to the next one, and touching it lists them all. Swiping over a page does neither, so a chart can be dragged.
- **Ours:** An open web app has the whole screen under its bar. The bar's "⋮" menu has the other places. The boat's settings that are pages of the web UI keep the rail.
- An arrow goes back to the page before. An X closes something that opened over the page. [Material](https://m3.material.io/components/dialogs/guidelines)

## Bars

- A large title is for a page that deserves the emphasis, since it takes a lot of height. [Android](https://developer.android.com/design/ui/mobile/guides/foundations/translate-designs#navbars-to-top-app-bars) **Ours:** the main pages have one, and pages inside them have the small bar.
- A title is never cut short. In a large bar it can take two lines. [Material](https://m3.material.io/components/app-bars/guidelines)
- One action in the bar, or two. [Material](https://m3.material.io/components/app-bars/guidelines) **Ours:** an open web app has a slim bar with the arrow, its name and a "…" menu.
- The bar has the page's color at rest, and another once something is under it. [Material](https://m3.material.io/components/app-bars/guidelines)
- The app draws behind the status bar and the system's navigation, and keeps text and controls clear of both and of the camera. [Android](https://developer.android.com/design/ui/mobile/guides/layout-and-content/edge-to-edge)

## Lists and settings

- Rows have no chevron. [Android](https://developer.android.com/design/ui/mobile/guides/foundations/translate-designs#content-controls)
- In settings, a row's second line is its current value, and its title has no "Set" or "Change". [Android](https://source.android.com/docs/core/settings/settings-guidelines#use_a_clear_title_and_status) **Ours:** a live reading sits at the end of the row, so numbers line up.
- A group in cards is held together by gaps, not lines. [Material](https://m3.material.io/components/lists/guidelines)
- A row does one thing when touched, and has one switch, box or circle at most. Anything more is a button at its end. [Material](https://m3.material.io/components/lists/guidelines)
- A settings page has 15 rows at most. More become pages of their own, named after the row that opens them. [Android](https://developer.android.com/design/ui/mobile/guides/patterns/settings#containment) **Ours:** a boat's page is longer for an admin. It lists every one of the boat's settings, in the web's groups.
- A page that turns one feature on has the large switch at the top. Turning it off disables everything under it. [Android](https://source.android.com/docs/core/settings/settings-guidelines#main_setting)
- An explanation is plain text at the bottom. It doesn't look like a row to touch. [Android](https://source.android.com/docs/core/settings/settings-guidelines#footer)
- **Ours:** a swiped row gets narrower beside its buttons and its words wrap, so all of it can be read while someone decides. Where that leaves too little room for them, the buttons go under the row.
- What a swipe does also has a button. [Android](https://developer.android.com/design/ui/mobile/guides/foundations/accessibility#design-motor)

## Forms

- One field is a dialog. Several are a page of their own, with an X and Save. [Android](https://source.android.com/docs/core/settings/settings-guidelines#forms)
- Leaving a form with unsaved changes asks first. [Material](https://m3.material.io/components/dialogs/guidelines)
- The label stays visible, on one line. An error takes the place of the help under the field and says how to fix it. [Material](https://m3.material.io/components/text-fields/guidelines)
- The keyboard never covers the field in use. [Android](https://github.com/android/skills/blob/main/system/edge-to-edge/SKILL.md)
- User names and passwords are marked as such, so the password manager can fill them in. [Quality](https://developer.android.com/docs/quality-guidelines/core-app-quality#Autofill_Hints)

## Choices

| Choosing | Use | From |
| --- | --- | --- |
| On or off | A switch, which works at once | [Material](https://m3.material.io/components/switch/guidelines) |
| One setting out of several | A row with the current choice, which opens a dialog or page of radio buttons | [Android](https://source.android.com/docs/core/settings/settings-guidelines#radio_button_selection_screen) |
| One of many inside a form | A dropdown menu | [Material](https://m3.material.io/components/radio-button/guidelines) |
| Several of many | Checkboxes | [Material](https://m3.material.io/components/radio-button/guidelines) |
| Two or three views of the same thing | Connected buttons | [Material](https://m3.material.io/components/segmented-buttons/guidelines) |

## Actions

- A floating button is for the one thing a page is for, such as making something new. [Material](https://m3.material.io/components/floating-action-button/guidelines) **Ours:** a short list in settings ends with an "Add" row instead, as Android's own Wi-Fi settings do.
- On a tablet the floating button moves to the top of the rail. [Material](https://m3.material.io/components/navigation-rail/guidelines)
- A list can scroll far enough that the floating button covers none of it. **Ours.**
- One filled button on a page, with one to three words. Two choices that are equally good are both filled. [Material](https://m3.material.io/components/buttons/guidelines)

## Asking and telling

- A dialog's title says what is being decided, such as "Remove Aurora?". It has two actions at most, and the one that goes ahead is last. [Material](https://m3.material.io/components/dialogs/guidelines)
- A sheet from the bottom is for a list or extra details on a phone, and is 640 dp wide at most. [Material](https://m3.material.io/components/bottom-sheets/guidelines)
- A snackbar is for something minor. It has one action at most, sits above a floating button, and is never the only way to do something. [Material](https://m3.material.io/components/snackbar/guidelines)
- A connection that stays lost is a line on the page, not a snackbar. **Ours.**
- An empty page says what goes there and offers the next step. **Ours.**
- Loading shows nothing for the first moment, then one spinner for the whole group. [Material](https://m3.material.io/components/loading-indicator/guidelines)

## Touch and text

- Anything to touch is at least 48 by 48 dp. [Quality](https://developer.android.com/docs/quality-guidelines/core-app-quality#Touch_Target_Size)
- Text grows to twice its size. Rows and dialogs grow with it, and things side by side stack. [Material](https://m3.material.io/foundations/writing/text-resizing)
- Only text moves when a row stacks. Its buttons stay at the end. **Ours.**
- Text is only cut short where the whole of it can be seen some other way. [Material](https://m3.material.io/foundations/writing/text-truncation)
- Sentence case everywhere. [Material](https://m3.material.io/foundations/content-design/style-guide/ux-writing-best-practices)

## Accessibility

- Small text has 4.5:1 contrast with what is behind it. Large text and icons have 3:1. [Quality](https://developer.android.com/docs/quality-guidelines/core-app-quality#Visual_Contrast)
- Nothing depends on color alone. An alarm has a shape and a word too. [Android](https://developer.android.com/design/ui/mobile/guides/styles/color#accessibility-and-color)
- An icon without a word has a description. One beside its word has none. [Quality](https://developer.android.com/docs/quality-guidelines/core-app-quality#Content_Description)
- On a tablet, everything can be reached with a keyboard, and it shows what has focus. [Quality LS-I3 and LS-U4](https://developer.android.com/docs/quality-guidelines/large-screen-app-quality)

## Color

- Colors are used in their pairs, such as `onPrimary` on `primary`. `outline` draws what needs to be seen, and `outlineVariant` what separates. [Material](https://m3.material.io/styles/color/roles)
- Google recommends taking colors from the wallpaper. [Android](https://developer.android.com/design/ui/mobile/guides/styles/themes#takeaways) **Ours:** we don't, as [design-system.md](../native/design-system.md#color) explains.
- Light and dark both work, and a choice in the app starts at the device's own setting. [Android](https://developer.android.com/develop/ui/views/theming/darktheme#change-themes) **Ours:** the boat comes before the device.

## Motion and touch feedback

- The system's transitions, with little bounce. [Material](https://m3.material.io/styles/motion/overview)
- The Back gesture shows where it leads before it is let go. [Android](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture)
- Haptics are short and rare, and use the system's constants. [Android](https://developer.android.com/develop/ui/views/haptics/haptics-principles)

## Notifications

- Each kind of notification has a channel, because people silence them one by one. [Android](https://developer.android.com/develop/ui/views/notifications/channels) **Ours:** its name says what it carries, such as "Alarms". It doesn't say how loud it is.
- The title is about 30 characters and the text about 40, and neither repeats the other. [Android](https://developer.android.com/design/ui/mobile/guides/home-screen/notifications#style)
- The notification that shows while the app listens can stop it. [Android](https://developer.android.com/design/ui/mobile/guides/home-screen/notifications#required-notifications)
- **Ours:** Touching a notification opens the page of what it's about, and Back goes to Notifications.
- **Ours:** The full-screen alarm has the answers first, then Open, each in words. Stop the sound here shows only when Silence isn't offered or an answer didn't reach the boat, so something always stops the sound.
- Only alarms and calls may take over the screen. Where someone hasn't allowed it, the app says so and links to the setting. [Android](https://developer.android.com/about/versions/14/behavior-changes-14)

## Permissions

- Ask when someone uses what needs it, not when the app opens. [Quality](https://developer.android.com/docs/quality-guidelines/core-app-quality#Runtime_Permissions)
- After a no, stay on the page, say what won't work, and let the rest go on. [Android](https://developer.android.com/training/permissions/requesting#handle-denial)
- The app never opens Android's settings by itself. It offers a button. **Ours.**
- Reaching a boat needs Android's permission for the local network, from Android 17. [Android](https://developer.android.com/privacy-and-security/local-network-permission)

## Search

- The field says what is searched. It takes the whole screen on a phone and opens in place on a tablet. [Material](https://m3.material.io/components/search/guidelines)

## Starting

- The system's splash screen, and none of our own. [Android](https://developer.android.com/develop/ui/views/launch/splash-screen)
- **Ours:** The first pages have a title and full-width buttons in the middle of the screen. Request access and Sign in with a password are both filled, and the way past is a text button. The arrow and the system's Back both undo the last step.
- The icon has a one-color version for people who tint their icons. [Android](https://developer.android.com/develop/ui/views/launch/icon_design_adaptive)
