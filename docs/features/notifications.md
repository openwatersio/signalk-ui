# Notifications

The goal is **one place for everything on the boat that needs the crew's attention**. Whatever raises it, from a low tank or a dragging anchor to an add-on or Signal K itself, it shows up here, and answering it once answers it on every device.

This is new to the main UI rather than a page carried over from the stock admin UI. What comes next, such as taking over the screen when nobody answers, is in the [spec](../specs/notifications.md).

<img src="../screenshots/notifications.png" alt="Notifications in dark colors, with an alarm, a warning and an alert waiting" width="800">

## What shows up

| | What | Who sees it |
| --- | --- | --- |
| **Boat** | Anything raised in Signal K's `notifications`: a value past its limit, a man overboard, or whatever an add-on or instrument reports | Everyone |
| **Access requests** | A person requesting an account, or a device requesting access | Admins |
| **Signal K** | An add-on that is failing or couldn't be installed, Signal K and add-on updates, and a history add-on that isn't running | Admins |

Those nobody has acknowledged come first, then the most urgent, then the newest. Each level has its own shape as well as its own color, so they can be told apart at night.

The message is what the limit, add-on or instrument gave it, word for word. A limit saved without a message gets one made from its value's name and its range, in the units the value is shown in.

The page says that nothing needs attention only once Signal K has said what there is. While an add-on reports an error that hasn't lasted long enough to list, it says which one it is checking.

An add-on doesn't need to know about this UI. It raises a notification in Signal K as it does for any other app.

## Where it shows

- **A toast** over the page says what needs an answer or has just arrived.
  - An alarm, an emergency or an access request stays until someone answers it on any device or it ends. It is there when the page opens, and comes back when someone leaves Notifications. An alarm can be answered on its toast, even with a dialog open. Touching an access request opens it in Notifications.
  - Anything else shows only when it's new, and leaves after a few seconds.
  - Several at once share a toast. A page that already says the same shows none.
  - An app that fills the screen leaves full screen when an alarm or emergency arrives.
- **The bell** in the main menu, on every page, leads to the list. It counts what is waiting and takes the color of the most urgent.
- **In Data,** a value with a notification is marked, and so are the levels that lead to it. The notification is also a card on that value's page.
- **Each row** leads to where it's dealt with: the value it's about, or the page for that update. An access request is answered in place.

<img src="../screenshots/notifications-toast.png" alt="A toast over Home saying the anchor is dragging" width="800">

## Sound

Every device with the UI open sounds for the boat's notifications, and tries harder the longer nobody answers.

| | Starts with | While nobody answers |
| --- | --- | --- |
| **Alert** | One soft chime | |
| **Warning** | Two soft notes | The chime repeats from 1 minute, closer together from 3, and it sounds like an alarm from 5 |
| **Alarm** | An alarm of three notes, which reaches full volume over 10 seconds | The notes come faster from 1 minute |
| **Emergency** | A continuous two-tone alarm, at full volume almost at once | |

One notification sounds at a time, the most urgent, and in a browser with several tabs open one tab does. An alert or warning that was already there when the page opened doesn't chime for having been there.

- **Answering it on any device** stops the sound on all of them. Silence does too, except for an emergency.
- **Quiet this device** is in a bar above every page while an alarm sounds. It stops the sound on the device in your hand and tells nobody else, so it works for someone who can't answer. An emergency sounds again after 1 minute and anything else after 5, or as soon as something more urgent arrives. **Sound again** ends it early.
- **A limit with its sound turned off** makes none, and neither does one nobody has set a sound for. Its row on the value's page says "No sound". An emergency sounds either way.
- **Preferences** has a switch for sound, its volume, and a test. They belong to the device. Sound is on to begin with.
- **"Sound is off until you touch the screen"** shows when the browser is holding sound back, which most do until someone touches the page.
- **An iPhone switched to silent** still sounds an alarm, where the browser allows it, and stays quiet for a chime.

## Answering

**Acknowledge** says someone has seen it. It stays in the list, below the ones still waiting, until the condition ends. **Silence** says it shouldn't sound, for this UI and every other app that follows Signal K. An emergency can't be silenced, which is Signal K's rule.

**Approve** and **Deny** answer an access request. They come under the permission and, for a device, when it expires, which are always in view. The permission starts as what was asked for, or Read only when nothing was, and can be anything up to Admin. Requests have no page in Settings, since once answered there is nothing left to manage: an approved person is in Users, and a device in Devices.

**Dismiss** hides a failing add-on from Notifications for every admin on every device, while it stays marked in Add-ons. It comes back if the add-on fails again after working for 10 minutes, or if another try at installing it fails. An add-on that reports an error is listed once the error has lasted a minute.

Closing a toast answers nothing. It stays in the list. The toast is then gone from that screen until the page is opened again, it becomes more urgent, or it is raised again, as it is when Signal K restarts. A silenced alarm keeps its toast, since nobody has acknowledged it.

Answers go to Signal K and come back to every device. Someone who can only read sees notifications without the buttons.

## What it doesn't do yet

- It works while the UI is open. It can't reach a phone that is asleep or ashore, and an iPhone or iPad makes no sound while another app is in front.
- After Signal K stops answering, an alarm that was sounding goes on until this device is quieted or its sound is turned off, since nothing says that it ended. Nothing gets louder meanwhile.
- A new alarm makes no sound on a device that was quieted for another alarm, until the 5 minutes are over. Its toast still shows, and so does the bar that says the device is quiet.
- A dialog covers the bar with **Quiet this device**. An alarm can still be answered on its toast.
- An app that makes its own alarm sound, such as KIP, sounds as well.
- It keeps no history. A notification leaves the list when it ends.
- With security off, dismissing a failing add-on hides it in that browser only, because Signal K keeps nothing for apps then.
- A failing add-on's recovery, or another failed try at installing it, is only noticed while an admin has the UI open. The 10 minutes start again when the connection drops.
- With a dialog open, a toast can be touched or clicked but not reached with the Tab key. Closing the dialog first gets there.
- Two sources reporting the same thing show as two notifications.
