# Notifications

The goal is **one place for everything on the boat that needs the crew's attention**. Whatever raises it, from a low tank or a dragging anchor to an add-on or Signal K itself, it shows up here, and answering it once answers it on every device.

This is new to the main UI rather than a page carried over from the stock admin UI. What comes next, such as sound and getting louder when nobody answers, is in the [spec](../specs/notifications.md).

## What shows up

| | What | Who sees it |
| --- | --- | --- |
| **Boat** | Anything raised in Signal K's `notifications`: a value past its limit, a man overboard, or whatever an add-on or instrument reports | Everyone |
| **Access requests** | A person requesting an account, or a device requesting access | Admins |
| **Signal K** | A restart that's needed, Signal K and add-on updates, and a history add-on that isn't running | Admins |

Those nobody has acknowledged come first, then the most urgent, then the newest. Each level has its own shape as well as its own color, so they can be told apart at night.

An add-on doesn't need to know about this UI. It raises a notification in Signal K as it does for any other app.

## Where it shows

- **The bell** in the main menu, on every page, leads to the list. It counts what is waiting and takes the color of the most urgent.
- **In Data,** a value with a notification is marked, and so are the levels that lead to it. The notification is also a card on that value's page.
- **Each row** leads to where it's dealt with: the value it's about, or the page for that update. An access request is answered in place.

## Answering

**Acknowledge** says someone has seen it. It stays in the list, below the ones still waiting, until the condition ends. **Silence** says it shouldn't sound, for this UI and every other app that follows Signal K. An emergency can't be silenced, which is Signal K's rule.

**Approve** and **Deny** answer an access request. They come under the permission and, for a device, when it expires, which are always in view. The permission starts as what was asked for, or Read only when nothing was, and can be anything up to Admin. Requests have no page in Settings, since once answered there is nothing left to manage: an approved person is in Users, and a device in Devices.

Answers go to Signal K and come back to every device, and this UI keeps no record of its own. Someone who can only read sees notifications without the buttons.

## What it doesn't do yet

- It makes no sound, and nothing appears over the page you're on.
- It works while the UI is open. It can't reach a phone that is asleep or ashore.
- It keeps no history. A notification leaves the list when it ends.
- Two sources reporting the same thing show as two notifications.
