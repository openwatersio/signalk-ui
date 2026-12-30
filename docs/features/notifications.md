# Notifications

The goal is **one place for everything on the boat that needs the crew's attention**. Whatever raises it, from a low tank or a dragging anchor to a plugin or Signal K itself, it shows up here, and answering it once answers it on every device.

This is new to the main UI rather than a page carried over from the stock admin UI. What comes next, such as reaching a phone that is asleep, is in the [spec](../specs/notifications.md).

<img src="../screenshots/notifications.png" alt="Notifications in dark colors, with an alarm, a warning and an alert waiting" width="800">

## What shows up

| | What | Who sees it |
| --- | --- | --- |
| **The boat's** | Anything raised in Signal K's `notifications`: a value past its limit, a man overboard, or whatever a plugin or instrument reports | Everyone |
| **Access requests** | A person requesting an account, or a device requesting access | Admins |
| **Signal K's own** | A plugin that is failing or couldn't be installed, Signal K and plugin updates, and a history plugin that isn't keeping history | Admins |

It is all one list, in that order. Each row says what it is with its icon and its words. Of the boat's, those nobody has acknowledged come first, then the most urgent, then the newest. Each level has its own shape as well as its own color, so they can be told apart at night.

One that ends before anyone acknowledges it stays at the bottom of the list as "Alarm · ended 12 min ago", so an alarm that came and went isn't missed. It leaves when someone [clears](#answering) it, when it is raised again, or after a day. Nothing counts it in the menu, since it needs no answer. Each device keeps its own list of these, for as long as the page is open. One that ended while the connection was down is there too, without a time, within 5 minutes of the connection coming back.

<img src="../screenshots/notifications-ended.png" alt="Notifications with a low battery that waits for an answer, and below it, dimmed, an anchor alarm that has ended" width="800">

The message is what the limit, plugin or instrument gave it, word for word. A limit saved without a message gets one made from its value's name and its range, in the units the value is shown in.

The page says that nothing needs attention only once Signal K has said what there is. While a plugin reports an error that hasn't lasted long enough to list, it says which one it is checking.

A plugin doesn't need to know about this UI. It raises a notification in Signal K as it does for any other app.

## Where it shows

- **A bar** over the page's own says what is wrong on the boat, in red for an emergency or alarm, amber for a warning and blue for an alert. At night they are all red or orange. Nothing else on the page moves.
  - An alarm or emergency stays until someone answers it on any device or it ends. It is there when the page opens, and comes back when someone leaves Notifications. It is silenced or acknowledged on the bar, even with a dialog open.
  - A warning or alert shows only when it's new, and leaves after a few seconds.
  - The bar shows the most urgent, and how many more there are. A page that already says the same shows none.
  - An app that fills the screen leaves full screen when an alarm or emergency needs an answer.
- **The whole screen** shows an emergency at once, and an alarm that nobody has answered for a minute, over whatever is open. Acknowledge takes it away on every device. Silence stops the sound and puts the alarm back in its bar. Touching the message opens the value it's about. What it covered is as it was afterwards. At night the screen stays dark, with only the words and buttons in red.
- **A toast** tells admins that someone wants access, or that an update or a plugin needs them. An access request stays until it is answered, and touching it opens it in Notifications. The others leave after a few seconds.
- **Notifications in the main menu** leads to the list from every page. On a phone, an open app has it in its More menu. It counts what is waiting and takes the color of the most urgent.
- **In Data,** a value with a notification is marked, and so are the levels that lead to it. Touching the mark on a level opens the notification. The notification is also a card on that value's page.
- **Each row** leads to where it's dealt with: the value it's about, or the page for that update. An access request is answered in place.

<img src="../screenshots/notifications-toast.png" alt="A red bar at the top of Home saying the anchor is dragging, with Silence and Acknowledge at its end" width="800">

<img src="../screenshots/notifications-takeover.png" alt="A red screen saying the anchor is dragging, with large Silence and Acknowledge buttons" width="800">

## Sound

Every device with the UI open sounds for the boat's notifications, and tries harder the longer nobody answers. Every level plays the same tune on a marimba, and the more urgent it is, the more of the tune there is.

| | Starts with | While nobody answers |
| --- | --- | --- |
| **Alert** | The first two notes, once | |
| **Warning** | Three notes that end like a question, once | It repeats from 1 minute, closer together from 3, and it sounds like an alarm from 5 |
| **Alarm** | The tune, and then a rest | An answer, a low part, harmony and a quicker pace join over a minute and a half. From 1 minute it no longer rests |
| **Emergency** | All the parts from the first note, without a rest | |

One notification sounds at a time, the most urgent, and in a browser with several tabs open one tab does. An alert or warning that was already there when the page opened doesn't chime for having been there.

- **[Silencing or acknowledging it](#answering)** on any device stops the sound on all of them.
- **A state Signal K has no name for,** such as `warning` or `critical`, counts as a warning. Only `normal`, `nominal` and no state at all mean that nothing is wrong.
- **A limit with its sound disabled** makes none, and neither does one nobody has set a sound for. Its row on the value's page says "No sound". An emergency sounds either way.
- **Settings** has a switch for sound, its volume, and a test. They belong to the device. Sound is on to begin with.
- **"Touch for sound"** is on an alarm, wherever it shows, while the browser is holding sound back, which most do until someone touches the page.
- **An iPhone switched to silent** still sounds an alarm, where the browser allows it, and stays quiet for a chime.

## Answering

A warning or an alarm has two answers, and one that was acknowledged can have a third. All are for everyone.

- **Silence**, the bell with a slash, stops the sound on every device. The notification still waits: an alarm stays over the page as "Alarm · silenced" until someone acknowledges it or it ends. It sounds again if it gets more urgent, or ends and comes back.
- **Acknowledge**, the check, says someone has seen it. The sound stops on every device, and the notification stays in the list, below the ones still waiting, until the condition ends.
- **Clear** ends one that was acknowledged and takes it off every device. It is there only when Signal K says the notification can be cleared, which it does for one raised through its notifications API, such as a collision alarm from an app that has since been closed. One from a limit, a plugin's data or an instrument ends when its source says so. Clearing can't be undone, though an app that is still open can raise it again.
  - **With a mouse,** press the x on its row.
  - **On a touch screen,** swipe its row to the left. A long swipe clears it, and a short one shows a Clear button.
  - **Clear all** in the More menu at the top clears every one that was acknowledged and can be cleared.
  - **One that ended** before anyone acknowledged it is cleared in the same ways, but only from the device in use. Someone who can't answer can clear it too.

<img src="../screenshots/notifications-clear.png" alt="An acknowledged collision alarm in Notifications, with an x to clear it, and the More menu at the top" width="800">

An emergency that waits has only Acknowledge, because Signal K doesn't let one be silenced. So does an alert, or anything else with no sound left to stop.

**Approve** and **Deny** answer an access request. They come under the permission and, for a device, when it expires, which are always in view. The permission starts as what was asked for, or Read only when nothing was, and can be anything up to Admin. Requests have no page in Settings, since once answered there is nothing left to manage: an approved person is in Users, and a device in Devices. When two requests use the same name, neither can be approved, because Signal K goes by the name and could give the answer to the other one. Deny on either denies both, and they can ask again.

**Dismiss** hides a failing plugin from Notifications for every admin on every device, while it stays marked in Plugins. It comes back if the plugin fails again after working for 10 minutes, or if another try at installing it fails. A plugin that reports an error is listed once the error has lasted a minute.

An alarm or emergency over the page has no way to close it but these two. Anything else can be closed, and so can an alarm by someone who can't answer it or whose answer failed. Closing answers nothing: it stays in the list, and is gone from that screen until the page is opened again, it becomes more urgent, or it is raised again, as it is when Signal K restarts.

Answers go to Signal K and come back to every device. Someone who isn't signed in, or can only view, has none. They can disable all sound for their own device in Settings, emergencies included.

## What it doesn't do yet

- It works while the UI is open. It can't reach a phone that is asleep or ashore, and an iPhone or iPad makes no sound while another app is in front.
- After Signal K stops answering, an alarm that was sounding goes on until this device's sound is disabled, since nothing says that it ended and no answer can get through. The same goes for one that sounds while Signal K's notification handling is disabled.
- Nobody can quiet an alarm for a while. Silence has no end and can't be undone, so one that nobody acknowledges stays quiet until it ends or gets more urgent.
- A value that hovers at its limit sounds again each time it comes back, even just after someone silenced it.
- With the Anchor Alarm plugin's warning enabled, silencing or acknowledging the warning takes the sound off the alarm that follows when the anchor drags. The plugin copies the sound setting that the answer took away.
- Over changes that weren't saved, the sign-in page has no answers and no way to Settings. An alarm sounds there until someone signs in, leaves the page or answers on another device.
- Sound settings are kept for each address. A device with the UI open at two addresses of the same boat sounds twice.
- An app that makes its own alarm sound, such as KIP, sounds as well.
- The sign-in page of a boat that isn't open to everyone shows no alarms, and doesn't say so. Signal K sends notifications only to someone signed in. Over changes that weren't saved, alarms show without saying what they are, until Signal K stops sending them.
- It keeps no history. One that ended is listed only on a device that was connected while it was raised, until the page is reloaded or someone signs in or out.
- One that ended after someone changed its limit can show Signal K's own message for the limit, with the value's path and in its stored unit.
- The phone apps have no Clear yet, and don't list what ended.
- With security disabled, dismissing a failing plugin hides it in that browser only, because Signal K keeps nothing for apps then.
- A failing plugin's recovery, or another failed try at installing it, is only noticed while an admin has the UI open. The 10 minutes start again when the connection drops.
- With a dialog open, an alarm's bar can be touched or clicked but not reached with the Tab key. Closing the dialog first gets there. The sign-in page over changes that weren't saved can't be closed without signing in or giving them up.
- Two sources reporting the same thing show as two notifications.
