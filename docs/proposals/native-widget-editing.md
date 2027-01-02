# Editing a dashboard's widgets in the apps

On the web, someone can add, move, resize, set up and remove the widgets and apps on a dashboard. This is how the iOS and Android apps would do the same, in the way each platform's own home screen does it.

**Status: a proposal, as of 2027-01-02. Nothing here is built.** Four choices are [to be made](#what-to-decide), each with a recommendation. The pictures on a dark background are sketches. The ones marked Web are the web UI that day.

What is saved doesn't change. The apps use the web's [grid](../specs/home.md#the-grid), its [kinds of widget](../specs/widgets.md#widgets-on-home), its settings and its words.

## What to decide

| | The choice | Recommended | On the web |
| --- | --- | --- | --- |
| 1 | [What holding a widget does](#moving) | Opens its menu. Moving the finger picks it up and starts editing | Starts editing at once |
| 2 | [How a widget is resized on a phone](#resizing) | By a handle on it, and from its menu | From its menu |
| 3 | [Where the widgets to add are listed](#adding) | In a sheet over half the screen | In a sheet over nearly all of it |
| 4 | [Where a widget's settings open](#settings) | Where the real widget stays in view: under it on an iPhone, beside the dashboard on a tablet. On an Android phone, a full screen with the widget at the top | In a sheet with pictures of each size, or a dialog over the dashboard |

## Moving

![Holding a widget. On the web editing starts. On an iPhone and on Android its menu opens, and moving the finger picks it up](native-widget-editing/move.png)

Hold a widget and its menu opens: Settings, its sizes, Edit, and "Remove from this dashboard". Keep the finger down and move, and the menu goes, the widget lifts and editing starts. It can be let go of anywhere, and the others make way as it passes.

So changing one widget's size or settings takes a hold and a touch, without starting and ending an edit. That saves at once. An admin is asked whom it is for, as Done asks. Removing one this way asks first, since there is no Cancel to bring it back.

While editing, the widgets and their places work as they do on the web:

- A widget follows the finger as soon as it moves, and the button on its corner removes it.
- Touching one opens a menu with its settings, its sizes, "Move earlier" and "Move later", and "Move to" another dashboard. On a tablet that has up, down, left and right, and wider, narrower, taller and shorter.
- Nothing is saved until Done.

| | What it follows |
| --- | --- |
| **iOS** | The Home Screen, where holding an app or a widget opens its menu with its sizes and [Edit Widget](https://support.apple.com/guide/iphone/add-edit-and-remove-widgets-iphb8f1bf206/ios), and [dragging moves it](https://support.apple.com/en-us/118610). Apple asks that whatever is in such a menu [can also be reached another way](https://developer.apple.com/design/human-interface-guidelines/context-menus), which "Edit" in the "…" menu gives |
| **Android** | The home screen, where a widget is [held and dragged](https://support.google.com/android/answer/9450271), and Material's menus, which open on a [press and hold](https://m3.material.io/components/menus/guidelines) |

**The web should change:** a right click on a widget could open the same menu without starting an edit. Holding one could too, on a touch screen.

## Resizing

![Resizing a widget on a phone. On the web its sizes are in a menu. On an iPhone its corner is pulled, and on Android one of its edges](native-widget-editing/resize.png)

While editing on a phone, a widget can be pulled to another of its sizes. It changes as soon as the finger is nearer to the next size, and the others make way. A kind with one size has no handle. The sizes stay in the menu too, for a wet screen.

| | How | What it follows |
| --- | --- | --- |
| **iOS** | A handle at the lower right of every widget | Control Center, where a control has a [handle at the lower right](https://support.apple.com/guide/iphone/use-and-customize-control-center-iph59095ec58/ios) |
| **Android** | The widget touched or moved last has an outline with a dot on each edge. Touching that one again opens its menu | The home screen, where a widget has [an outline with dots](https://support.google.com/android/answer/9450271) |

On a tablet both resize by whole cells, as the web does there. Any edge or corner can be pulled.

**The web should change:** it has corner handles on a tablet and a laptop, and could have the same one on a phone.

## Adding

![The widgets to add. On the web a sheet covers the dashboard. On an iPhone and on Android the sheet covers half of it](native-widget-editing/add.png)

"+" opens the list while editing. It has the web's kinds in the web's order, with the web's pictures and search. The sheet can be pulled up to the whole screen, and a search does that by itself.

1. Choose a kind, such as Gauge.
2. Choose its value, from a list that can be searched. A kind that is about a device, such as Battery, asks which one. An app is chosen here in the same way.
3. The new widget shows, with its [settings](#settings) open. Add keeps it. A gauge or level whose value has no range asks for one first, as on the web.

It goes where the web puts it: last on a phone, and in the largest space on a tablet.

| | How it looks | What it follows |
| --- | --- | --- |
| **iOS** | Pictures two across, each with its name. The value and the settings are further pages of the same sheet, since iOS shows [one sheet at a time](https://developer.apple.com/design/human-interface-guidelines/sheets) | The Home Screen's [list of widgets](https://support.apple.com/guide/iphone/add-edit-and-remove-widgets-iphb8f1bf206/ios), which can be scrolled and searched |
| **Android** | A list with a picture, a name and a line about each. The value and the settings are a full screen | Material's [bottom sheet](https://m3.material.io/components/bottom-sheets/guidelines) for a list, and the app's own rule that a form is a full screen |

On a tablet the list is in [the column that settings use](#on-a-tablet).

**The web should change:** it opens the settings first, with Value empty and Add turned off. Asking for the value first skips a page that can't be finished.

## Settings

![A widget's settings. On the web pictures of its sizes are above the form. On an iPhone the real widget is in view above the sheet. On Android the form is a full screen with the widget at the top](native-widget-editing/settings.png)

The form is the web's: Value, what a graph has, and Advanced. Size is a row in it.

- **On an iPhone the form is a sheet over half the screen,** and the dashboard scrolls so that the widget is in view above it. The widget itself changes with each choice, at its real size among the others. Cancel puts it back. Apple describes sheets [that change what is behind them](https://developer.apple.com/design/human-interface-guidelines/sheets).
- **The sheet grows to the whole screen for the keyboard,** for a list of values, for large text and on a phone on its side. The widget is out of sight then.
- **On an Android phone the form is a full screen** with Close and Save, as every form there is. The widget is at the top, at its chosen size, and scrolls away with the form.
- **For a widget in the panel over a chart,** an iPhone does as Android does, because the sheet would cover the panel.

**The web should change:** a phone could show the form over half the screen too, with the real widget above it in place of the pictures.

### On a tablet

![A widget's settings on a tablet. On the web a dialog covers the blurred dashboard. In the apps a column is beside the dashboard](native-widget-editing/tablet.png)

The settings are a column at the side, and the dashboard takes the rest. All of it stays in view, including the widget being changed.

| | What it follows |
| --- | --- |
| **iPad** | The system's [inspector](https://developer.apple.com/documentation/swiftui/view/inspector(ispresented:content:)), a column in a wide window and a sheet in a narrow one |
| **Android tablet** | Material's [side sheet](https://m3.material.io/components/side-sheets/guidelines), which leaves the rest of the screen in use |

A tablet held upright is narrower, so a widget is small while its settings are open. There the same form could be a sheet over the lower half. That is best judged on a real tablet, with changing numbers.

**The web should change:** the same column would suit a laptop and a tablet, in place of a dialog that blurs the dashboard.

## Without a drag

Everything a drag does is also in a menu, on both platforms. That is for a wet screen and a pitching boat as much as for accessibility, and it meets [WCAG's rule on dragging](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html). VoiceOver and TalkBack get the same moves as actions on each widget.

At the largest text sizes a tablet shows [a dashboard as a list](../native/web-patterns.md). Widgets are then moved and resized from the menu alone.

## Making a widget by hand

Where that starts on the web is open, so this plan leaves it out. [The spec](../specs/widgets.md#making-one-by-hand) has what it does.

| What depends on it | Until it is decided |
| --- | --- |
| Whether the list of widgets to add has a place for it | The list has the kinds that come with the UI, and App |
| Whether a widget's settings lead to changing its fields | They don't |
| The screens that choose and order the fields | Not designed here |

Nothing else waits for it. A widget made by hand on the web is moved, resized and removed in the apps like any other, and keeps its definition.

## Building it

Each step is a pull request for both apps, and is useful without the next.

| Step | What | Shared cases it needs |
| --- | --- | --- |
| 1 | The menu on a hold, and moving and removing on a phone | The order after a move, and a move to another dashboard |
| 2 | Resizing on a phone | The size that is saved, with the places on larger screens left alone |
| 3 | Moving and resizing on a tablet | The places after each move, step and change of size, on both grids |
| 4 | Settings | What is saved for each choice, and what is left out because it is the default |
| 5 | Adding a widget or an app | Where a new one goes, and a new dashboard when one is full |

The cases come from the web's own code and go in [test/contract/saved/dashboards.json](../../test/contract/saved/dashboards.json), which the web and both apps run. What an app doesn't know in a saved dashboard stays as it was.

- **The drag is our own on both platforms.** SwiftUI can [reorder a grid](https://developer.apple.com/documentation/swiftui/reordering-items-in-lists-stacks-grids-and-custom-layouts) from iOS 27, and the app supports iOS 26.1. We found nothing in Compose that reorders a grid. Neither would place things freely on a tablet's cells.
- **Opening a menu and then dragging with the same finger is the part most likely to go wrong.** It is tried first, on a real phone of each kind, before the rest of step 1.
- **It builds on the apps' editing of dashboards,** which changes their names, icons and order.
