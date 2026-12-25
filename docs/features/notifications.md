# Notifications

The goal is **one place for everything on the boat that needs the crew's attention**. Whatever raises it, from a low tank or a dragging anchor to a plugin or Signal K itself, it shows up here, and answering it once answers it on every device.

This is new to the main UI rather than a page carried over from the stock admin UI. What comes next, such as taking over the screen when nobody answers, is in the [spec](../specs/notifications.md).

<img src="../screenshots/notifications.png" alt="Notifications in dark colors, with an alarm, a warning and an alert waiting" width="800">

## What shows up

| | What | Who sees it |
| --- | --- | --- |
| **Boat** | Anything raised in Signal K's `notifications`: a value past its limit, a man overboard, or whatever a plugin or instrument reports | Everyone |
| **Access requests** | A person requesting an account, or a device requesting access | Admins |
| **Signal K** | A plugin that is failing or couldn't be installed, Signal K and plugin updates, and a history plugin that isn't running | Admins |

Those nobody has acknowledged come first, then the most urgent, then the newest. Each level has its own shape as well as its own color, so they can be told apart at night.

The message is what the limit, plugin or instrument gave it, word for word. A limit saved without a message gets one made from its value's name and its range, in the units the value is shown in.

The page says that nothing needs attention only once Signal K has said what there is. While a plugin reports an error that hasn't lasted long enough to list, it says which one it is checking.

A plugin doesn't need to know about this UI. It raises a notification in Signal K as it does for any other app.

## Where it shows

- **A toast** over the page says what needs an answer or has just arrived.
  - An alarm, an emergency or an access request stays until someone answers it on any device or it ends. It is there when the page opens, and comes back when someone leaves Notifications. An alarm is snoozed or acknowledged on its toast, even with a dialog open. Touching an access request opens it in Notifications.
  - Anything else shows only when it's new, and leaves after a few seconds.
  - Several at once share a toast. A page that already says the same shows none.
  - An app that fills the screen leaves full screen when an alarm or emergency needs an answer.
- **The bell** in the main menu, on every page, leads to the list. It counts what is waiting and takes the color of the most urgent.
- **In Data,** a value with a notification is marked, and so are the levels that lead to it. The notification is also a card on that value's page.
- **Each row** leads to where it's dealt with: the value it's about, or the page for that update. An access request is answered in place.

<img src="../screenshots/notifications-toast.png" alt="A toast over Home saying the anchor is dragging" width="800">

## Sound

Every device with the UI open sounds for the boat's notifications, and tries harder the longer nobody answers. Every level plays the same tune on a marimba, and the more urgent it is, the more of the tune there is.

| | Starts with | While nobody answers |
| --- | --- | --- |
| **Alert** | The first two notes, once | |
| **Warning** | Three notes that end like a question, once | It repeats from 1 minute, closer together from 3, and it sounds like an alarm from 5 |
| **Alarm** | The tune, and then a rest | An answer, a low part, harmony and a quicker pace join over a minute and a half. From 1 minute it no longer rests |
| **Emergency** | All the parts from the first note, without a rest | |

One notification sounds at a time, the most urgent, and in a browser with several tabs open one tab does. An alert or warning that was already there when the page opened doesn't chime for having been there.

- **Acknowledging it on any device** stops the sound on all of them, and [snoozing](#answering) stops it on one.
- **A limit with its sound turned off** makes none, and neither does one nobody has set a sound for. Its row on the value's page says "No sound". An emergency sounds either way.
- **Preferences** has a switch for sound, its volume, and a test. They belong to the device. Sound is on to begin with.
- **"Touch for sound"** is on an alarm, wherever it shows, while the browser is holding sound back, which most do until someone touches the page.
- **An iPhone switched to silent** still sounds an alarm, where the browser allows it, and stays quiet for a chime.

## Answering

A warning, an alarm or an emergency has two answers.

- **Snooze**, the bell with a slash, is for the device in your hand and tells nobody else, so it works for someone who isn't signed in. The sound stops and the toast leaves at the first touch, for 5 minutes. A menu then offers 1 hour, or until it ends. An emergency is snoozed for 1 minute, with no menu. The list says how long is left and can end it early. It also ends as soon as the notification gets more urgent, and it holds back no other notification.
- **Acknowledge**, the check, is for everyone and says someone has seen it. The sound stops on every device, and the notification stays in the list, below the ones still waiting, until the condition ends.

An alert has only Acknowledge.

**Approve** and **Deny** answer an access request. They come under the permission and, for a device, when it expires, which are always in view. The permission starts as what was asked for, or Read only when nothing was, and can be anything up to Admin. Requests have no page in Settings, since once answered there is nothing left to manage: an approved person is in Users, and a device in Devices. When two requests use the same name, neither can be approved, because Signal K goes by the name and could give the answer to the other one. Deny on either denies both, and they can ask again.

**Dismiss** hides a failing plugin from Notifications for every admin on every device, while it stays marked in Plugins. It comes back if the plugin fails again after working for 10 minutes, or if another try at installing it fails. A plugin that reports an error is listed once the error has lasted a minute.

The toast of an alarm or emergency has no way to close it but these two. Any other can be closed, which answers nothing: it stays in the list, and the toast is gone from that screen until the page is opened again, it becomes more urgent, or it is raised again, as it is when Signal K restarts.

Other than Snooze, answers go to Signal K and come back to every device. Someone who can only read has just Snooze.

## What it doesn't do yet

- It works while the UI is open. It can't reach a phone that is asleep or ashore, and an iPhone or iPad makes no sound while another app is in front.
- After Signal K stops answering, an alarm that was sounding goes on until it is snoozed or this device's sound is turned off, since nothing says that it ended.
- Signal K's own Silence, which stops the sound for every app and never comes back, isn't offered. One used elsewhere is followed.
- Sound settings and snoozes are kept for each address. A device with the UI open at two addresses of the same boat sounds twice.
- **Until it ends** can end early when the page is opened again, on every tab of that device. The page can't tell a new alarm from one whose value dipped back inside its limit for a moment, so it sounds. For a source that doesn't say when it raised the alarm, such as NMEA 2000, that happens an hour after the snooze.
- An app that makes its own alarm sound, such as KIP, sounds as well.
- The sign-in page of a boat that isn't open to everyone shows no alarms, and doesn't say so. Signal K sends notifications only to someone signed in. Over changes that weren't saved, alarms show without saying what they are, until Signal K stops sending them.
- It keeps no history. A notification leaves the list when it ends.
- With security off, dismissing a failing plugin hides it in that browser only, because Signal K keeps nothing for apps then.
- A failing plugin's recovery, or another failed try at installing it, is only noticed while an admin has the UI open. The 10 minutes start again when the connection drops.
- With a dialog open, a toast can be touched or clicked but not reached with the Tab key. Closing the dialog first gets there. The sign-in page over changes that weren't saved can't be closed without signing in or giving them up.
- Two sources reporting the same thing show as two notifications.
