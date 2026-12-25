# Answering an alarm from the phone

The proposed screens are drawings with made-up data. Each question under them has a recommended answer.

## The phones today

Nothing here can be answered. The most a phone can do is stop its own sound, and only from Android's lock screen.

### iPhone

| An alarm arrives | Locked | Notifications | The alarm's value | This phone's own request |
| --- | --- | --- | --- | --- |
| <img src="answering/today-iphone-arrives.png" alt="A banner over Home on an iPhone that says Shallow water, Alarm" width="200"> | <img src="answering/today-iphone-locked.jpg" alt="An iPhone's lock screen with two alerts" width="200"> | <img src="answering/today-iphone-list.png" alt="The iPhone's Notifications list with Shallow water and Strong wind" width="200"> | <img src="answering/today-iphone-value.png" alt="The iPhone's page for depth with the alarm on it" width="200"> | <img src="answering/today-iphone-request.png" alt="The iPhone's Notifications list with Waiting for approval" width="200"> |

### Android

| An alarm arrives | Locked | Notifications | The alarm's value | This phone's own request |
| --- | --- | --- | --- | --- |
| <img src="answering/today-android-arrives.png" alt="A banner over Home on Android that says Shallow water, Alarm" width="200"> | <img src="answering/today-android-locked.png" alt="A full screen alarm on Android with Open and Stop the sound here" width="200"> | <img src="answering/today-android-list.png" alt="Android's Notifications list with Shallow water and Strong wind" width="200"> | <img src="answering/today-android-value.png" alt="Android's page for depth with the alarm on it" width="200"> | <img src="answering/today-android-request.png" alt="Android's Notifications list with Waiting for approval" width="200"> |

## The web today

The bell with a line through it is Snooze, and the check mark is Acknowledge.

| An alarm arrives | Notifications | After Snooze | The alarm's value | A request, for admins |
| --- | --- | --- | --- | --- |
| <img src="answering/web-toast.jpg" alt="A message over Home in the web UI with Snooze and Acknowledge" width="200"> | <img src="answering/web-list.png" alt="The web UI's list with Snooze and Acknowledge on the alarm" width="200"> | <img src="answering/web-snooze.png" alt="The web UI's menu with For 5 minutes, For 1 hour, Until it ends and Stop snoozing" width="200"> | <img src="answering/web-value.png" alt="The web UI's page for depth with the alarm and both buttons" width="200"> | <img src="answering/web-request.png" alt="The web UI's access request with Permission, Expiration, Deny and Approve" width="200"> |

## The Alarm page

| iPhone | After Snooze | An emergency | Not signed in |
| --- | --- | --- | --- |
| <img src="answering/iphone-alarm.png" alt="An Alarm page on an iPhone with the depth, Acknowledge and Snooze" width="200"> | <img src="answering/iphone-snoozed.png" alt="The iPhone's Alarm page with the snooze menu open" width="200"> | <img src="answering/iphone-emergency.png" alt="Man overboard on an iPhone with Acknowledge and Snooze for 1 minute" width="200"> | <img src="answering/iphone-looking.png" alt="The iPhone's Alarm page with only Snooze" width="200"> |

| Android | After Snooze | An emergency | Not signed in |
| --- | --- | --- | --- |
| <img src="answering/android-alarm.png" alt="An Alarm page on Android with the depth, Acknowledge and Snooze" width="200"> | <img src="answering/android-snoozed.png" alt="Android's Alarm page with the snooze menu open" width="200"> | <img src="answering/android-emergency.png" alt="Man overboard on Android with Acknowledge and Snooze for 1 minute" width="200"> | <img src="answering/android-looking.png" alt="Android's Alarm page with only Snooze" width="200"> |

1. **Does Snooze quiet this phone or everyone's?** This phone, like the web. Acknowledge is the one for everyone.
2. **What does an emergency offer?** Acknowledge, and Snooze for 1 minute with no longer choice, like the web.
3. **What does someone who isn't signed in see?** The same page with only Snooze.

## The Notifications list

| iPhone | Swiped | Android | Swiped |
| --- | --- | --- | --- |
| <img src="answering/iphone-list.png" alt="The iPhone's Notifications list with two alarms and an access request" width="200"> | <img src="answering/iphone-swipe.png" alt="An alarm swiped on an iPhone, with Snooze and Acknowledge beside it" width="200"> | <img src="answering/android-list.png" alt="Android's Notifications list with two alarms and an access request" width="200"> | <img src="answering/android-swipe.png" alt="An alarm being swiped on Android, with Snooze behind it" width="200"> |

4. **Does a swipe answer, or only the page?** Both. On iPhone a swipe shows the two buttons. On Android a swipe acts at once, so it only snoozes, and a slip of the thumb can't acknowledge for everyone.

## The Access request page

Only admins see it.

| iPhone | Permission | Android |
| --- | --- | --- |
| <img src="answering/iphone-request.png" alt="An access request on an iPhone with Permission, Expires, Approve and Deny" width="200"> | <img src="answering/iphone-permission.png" alt="The iPhone's Permission menu with Read only, Read and write and Admin" width="200"> | <img src="answering/android-request.png" alt="An access request on Android with Permission, Expires, Approve and Deny" width="200"> |

5. **What does Permission offer?** Read only, Read and write, and Admin. It starts at what was asked for, or at Read only.
6. **What does Expires offer?** Never, a day, a week, 30 days and a year, starting at Never. People have no Expires, only devices.

## Tapping an alert

| iPhone, the alert | opens this | Android, while locked | Android, the alert opens this |
| --- | --- | --- | --- |
| <img src="answering/today-iphone-locked.jpg" alt="An alert on an iPhone's lock screen" width="200"> | <img src="answering/iphone-alarm.png" alt="The iPhone's Alarm page" width="200"> | <img src="answering/android-full.png" alt="A full screen alarm on Android at night with Acknowledge and Snooze" width="200"> | <img src="answering/android-alarm.png" alt="Android's Alarm page" width="200"> |

7. **What does it open?** That alarm's page. Today it opens the Notifications list. Android's full screen alarm gets the same two buttons as the page.

## What it leaves out

- Buttons on the alert itself, for answering without opening the app.
- Acknowledging every alarm at once.
- Alarms that have ended.
- An alert on the phone when someone asks for access.

## What it would take

A few hours of a session's work for both apps, with tests and review.
