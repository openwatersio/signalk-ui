# Notifications

**Status: the page, the first version of the banner and the sound are built, and the rest is a proposal.** What works today is in [features/notifications.md](../features/notifications.md).

The goal is **one place for everything on the boat that needs the crew's attention**, from a low tank to a dragging anchor. This is the design for reaching it: how something gets noticed, how loud it is, and how it's answered. The evidence is in [Notifications](../research/alarms-and-connection/notifications.md), where the Notifications list sits is in [structure.md](../structure.md), and how it looks is in [look.md](../design/look.md).

## Why

- **Most of what a boat reports deserves a calm nudge.** A siren suits a dragging anchor. Today's apps can choose between a siren and silence, and there is room for a volume, a soft start and steps in between.
- **Time can tell us how hard to try.** A notification nobody has seen for ten minutes can ask louder than one that has just arrived.
- **Every app builds its own.** Freeboard-SK, KIP, Skip and five others each have a list, a badge and a sound. Sharing one system would mean one sound and one answer, and less for each author to build.
- **People have asked for it in the main UI** ([#1263](https://github.com/SignalK/signalk-server/issues/1263)).

## Goals

1. **One place.** Everything that needs the crew is here, whatever raised it. Nobody has to check each app.
2. **Calm by default.** Most notifications start as something you can see, and get louder only when nobody answers or things get worse.
3. **Never quiet when it matters.** A man overboard, a fire or a dragging anchor is immediate, everywhere, with no steps to climb.
4. **One answer for the whole boat.** Silence or acknowledge on a phone and the helm display stops too.
5. **One notification system a plugin can rely on** in place of building its own.
6. **The same on every client.** A browser tab, the installed web app and a native app agree on what a notification is and how urgent it has become.

## Two rules

1. **It works on the Signal K server people run today.** The design looks further ahead than that, and says which parts wait for the server.
2. **Signal K holds every fact about a notification.** This UI adds no store of its own for them. What the server can't hold today is a change to propose to the server, not something to keep beside it.

The second rule is what lets other clients join in. A plugin, the installed web app and a native app all read the same notifications from the same place, and none of them needs this UI's plugin to understand them.

A failing plugin is the one exception, because it isn't a notification in Signal K. The server gives its status and has nowhere to say that an admin has seen it. Raising a real notification for it would show it to everyone aboard and could sound in other apps, and the server forgets an acknowledgment when it restarts. So a dismissed failure is kept in Signal K's shared application data, as [below](#failing-plugins).

## Three separate things

Today's apps treat these as one. Keeping them apart is what makes room for escalation.

| | Question | Where it comes from |
| --- | --- | --- |
| **Priority** | How serious is it? | Whatever raised the notification. Signal K's `state` |
| **Status** | Has anyone answered? | The crew. Signal K's silenced and acknowledged |
| **Attention** | How hard are we trying to reach someone? | Worked out from the other two and the time |

Attention is never stored. Every client works it out from the same three facts, so they agree without talking to each other.

### Priority

Four, with Signal K's names.

| Priority | Signal K state | Means | Example |
| --- | --- | --- | --- |
| **Alert** | alert | Worth knowing | Fresh water under a quarter |
| **Warning** | warn | Needs attention soon | Battery at 20% |
| **Alarm** | alarm | Needs action now | Shallow water, anchor dragging |
| **Emergency** | emergency | Danger to life or the boat | Man overboard, fire, flooding |

`normal` and `nominal` mean that nothing needs anyone, and so does a notification without a state. Any other word counts as a warning: a plugin can send what it likes, and one nobody can rank still means that something isn't normal.

## The ladder

Five levels of attention. Each notification starts on one, and climbs while nobody answers.

| Level | Means |
| --- | --- |
| **1. Listed** | There for whoever looks |
| **2. Shown** | Put in front of whoever is at a screen, once, gently |
| **3. Asking** | Asking again, more often |
| **4. Sounding** | An alarm on everything that can make sound |
| **5. Reaching out** | Everything aboard, and people who aren't |

### Where each priority starts

The times are starting points, to be tuned on a boat. On the web they are set in one place, [ladder.ts](../../src/notifications/ladder.ts), with how often a chime repeats. How an alarm builds is beside its notes, in [player.ts](../../src/notifications/player.ts). The times of the sounds are the web's own. The climb is checked by the [cases](../../test/contract/ladder.json) the native apps share.

| Priority | Starts at | Climbs while unanswered | Stops at |
| --- | --- | --- | --- |
| **Alert** | Shown | Never by time alone | Shown |
| **Warning** | Shown | Asking after 1 minute, Sounding after 5 | Sounding |
| **Alarm** | Sounding | Reaching out after 1 minute | Reaching out |
| **Emergency** | Reaching out | | |

The five minutes come from IMO's rule for ship bridges, where a warning nobody acknowledges repeats or becomes an alarm within five minutes. The proposed Alerts API uses 300 seconds too.

A notification whose level has its sound disabled in the value's settings stops at Shown. That is how an admin says "never make a sound for this one" today, and it's a setting Signal K already holds. So does one whose level has no sound setting, since Signal K treats that as on screen only, and the limit's page says that it makes no sound. A limit added in this UI starts with sound on. An emergency takes no notice of any of this: it reaches out, with sound, until someone acknowledges it or it ends. The phone apps make [one exception](../native/design-system.md#alerts), for someone who isn't signed in.

### What stops the climb

- **Someone acknowledges it**, on any device. It goes down to Listed.
- **Someone silences it**, on any device. It goes down to Shown, without sound, and stays there. An emergency takes no notice of silence, even from an instrument that says it was silenced and takes the sound off it.
- **The condition ends.** If it comes back it starts from the bottom, unless that is within a minute and nobody had answered. A value that hovers at its limit is one notification that nobody has answered, whatever its priority.

### What makes it jump

- **The priority rises.** Signal K clears silence and acknowledge when a warning becomes an alarm, so it starts again from Sounding.
- **Time is short.** When the value is heading for its alarm limit and will get there before the ladder would, the notification starts higher. Depth at 4 m and steady is an alert. Depth at 4 m and shoaling to the limit in 40 seconds is an alarm. Each client works this out from the live value.
- **It's an emergency.** No steps.

### The clock

The climb is timed from when the notification was raised. Signal K says so reliably for some notifications and not others.

| Notification from | When it was raised |
| --- | --- |
| A limit on a value | Known. The server reports a limit's notification once, when the value crosses |
| The Notifications API, with a created time | Known. Every emergency raised through it has one |
| A source that repeats its notification, such as NMEA 2000 or an anchor alarm | Not known. Each repeat carries a new time |

For the last kind, a device counts from when it first saw the notification. One that was connected when the notification was raised is exact. One that wakes later starts the clock late and climbs late. A created time on every notification is the first thing to ask of the server.

- **A climb never starts later than the device first saw the notification,** whatever time it carries.
- **The boat's clock can be wrong,** such as a Raspberry Pi's before it has GPS. Ages are measured by the clock in the server's first message, not the device's own.
- **It starts again when the priority changes,** up or down. A created time says when the notification was first raised, so a device that saw the change counts from then.
- **It waits while the boat is out of reach,** since the notification may have ended or been answered. What was sounding goes on, and climbs no further until the boat is heard again. Its sound still builds within its level.
- **It carries on through a dropped connection,** for a notification that is back within 5 minutes, unless it carries a later time than before, which usually means it was raised again in between. That is the same time the [banner and toasts](#the-banner-and-toasts) allow.
- **It starts again after a restart that forgot the answer.** Somebody had already seen it, so it doesn't come back at its loudest. The time it carries counts only if it is later than the last one, since a boat's clock can go back when it restarts.

## What each client does

A level means the same thing everywhere. What it looks and sounds like depends on what the client can do.

| Level | In a browser | Installed web app | Native app |
| --- | --- | --- | --- |
| **Listed** | In Notifications, a count in the menu, color on the value | The same, and a count on its icon | Only in the app |
| **Shown** | A banner along one edge of every page, and one soft chime | The same, and a notification when it isn't in front | A notification |
| **Asking** | The banner stays, and the chime repeats, closer together | The same | A notification that breaks through Focus |
| **Sounding** | The banner stays until it is answered, with an alarm sound that builds | The same while it's open | A critical alert, with sound in the background |
| **Reaching out** | It takes over the screen | The same | The same, repeated |

A browser tab only does any of this while it's open and awake. Reaching a device that is asleep is covered in [Asleep and away](#asleep-and-away).

## Answering

Three answers, all for everyone.

| Action | What it does | Ends |
| --- | --- | --- |
| **Silence** | "I hear it." The sound stops on every device. The notification still waits for someone to acknowledge it | When the priority rises, or it ends and comes back |
| **Acknowledge** | "I've seen it." Sound and motion stop on every device, and the notification stays listed while the condition lasts | When the priority rises, or it ends and comes back |
| **Clear** | "It's over." The notification ends and leaves every list. Offered once it is acknowledged, and only where Signal K allows it | When whatever raised it reports it again |

- **All are Signal K's own.** It sends them to every client, so one device answers for all, whichever app is on it. Nothing about an answer is kept on a device.
- **One at a time.** Each is for one notification, since an answer that covers everything hides the one that arrived a moment before the tap. Clear all is the exception, because it takes only those someone has acknowledged.
- **Clear is for what nothing else will end.** Signal K allows it for a notification raised through its API, and says so in `canClear`. An app that raised one and was then closed [never ends it](../server-issues.md#a-notification-raised-through-the-api-outlives-the-app-that-raised-it). One from a limit, a plugin's data or an instrument belongs to its source, so it can't be cleared and has no Clear.
- **Clear follows Acknowledge.** It ends a notification for the whole boat and can't be undone, a man overboard included, so it isn't offered beside the answers to one that still waits. It takes the place of Acknowledge, and an answer can move another row under a finger, so its x takes no press in the second after it appears or after any answer on that device. A swipe has no such wait, since it can't be a press that was meant for something else.
- **With a mouse, Clear is an x on the row.** It is named "Clear", and looks like Silence and Acknowledge. On the value's page the notification has the x on every device.
- **On a touch screen a row is swiped away.** A finger going left moves it aside. A short swipe leaves a Clear button in view, and one past half the row clears it when the finger lifts. Going back before that, or touching anything else, puts it back. A swipe that starts within 24 px of the screen's edge is the browser's or the device's own. Only a row that can be cleared moves. The x is out of sight there and comes into view when a keyboard reaches it, and a screen reader finds it as on any device. A laptop with a touch screen has both.
- **Clear all is in the list's More menu,** which is there only while something can be cleared. It clears every one that was acknowledged and that Signal K allows, and leaves the rest. Signal K has no call for that, so each is checked and cleared by itself. When some are refused the others still go, and one message says how many couldn't be cleared. One that has already ended isn't counted.
- **In the phone apps a swipe shows Clear,** and a long swipe clears the notification. Before it clears, each app asks Signal K as the web UI does, and also checks that what it last heard is still acknowledged. Clear all is in a More menu at the top of Notifications, and an alarm's page has Clear where Acknowledge was, which takes no press in the second after it appears. A refusal shows on the row, or under the list for Clear all.
- **An emergency starts with only Acknowledge,** because Signal K refuses to silence one.
- **An alert starts with only Acknowledge,** because it chimes once. So does a notification that makes no sound, or is already silenced.
- **Only someone who may write to Signal K can answer.** Anyone else has no buttons, and can disable all sound for their own device in Settings.

## Fewer notifications

Softer sound doesn't fix a notification that shouldn't have fired.

| Tool | What it does | Today |
| --- | --- | --- |
| **One situation, one notification** | Two sources reporting the same low battery show as one notification, with both sources inside it | Each client is to group them. This one lists one for each source |
| **Settling in** | After a device reconnects, notifications it has already sounded don't sound again | Built for the banner, toasts and sound, for 5 minutes. Each client remembers on its own |
| **Wait** | The value has to stay past the limit for a set time. A tank that sloshes raises nothing | Merged in the server, not released. The limit editor offers it only when the server has it |
| **Margin** | The value has to come back past the limit by some amount before the notification ends | Needs the server |
| **Lost data** | A value with a limit that stops arriving is a warning of its own, so a dead sensor doesn't look like safe water | Needs the server |

## Sound

- **It adds no stress.** Whoever hears it may already have enough to deal with. The sounds are ones people would like to hear: a marimba, with nothing harsh, hurried or wailing.
- **Each says what it wants.** An alert is gentle, and an emergency demands an answer. All of them are one tune. An alert is its first two notes, a warning leaves a third hanging, an alarm completes it, and an emergency has every part from the first note.
- **It builds as music does.** An alarm nobody answers gains an answering phrase, a low part, harmony and a quicker pace, and rests less and less. It gets only a little louder. A change comes at the start of a bar.
- **Waking someone is for the native apps.** A browser can't be relied on to, so the web's sounds are chosen for people who are up. In the one study found, a low tone rich in harmonics woke far more sleepers than a high beep.
- **One notification sounds at a time**, the most urgent unanswered one.
- **Each device has a volume**, a switch for whether it makes sound at all, and a test button. These are the device's own settings and stay on it. Sound is on to begin with, on every device, at a moderate volume.
- **A warning nobody answers chimes from 1 minute** and sounds like an alarm from 5. Both times are to be tuned on a boat.
- **An iPhone switched to silent still sounds an alarm.** A chime follows the switch and stays quiet.
- **Made in the browser**, not played from a file, so a phone doesn't show a media player for it.
- **A browser that is holding sound back says so on the alarm,** as "touch for sound", and any touch lets it through. Nothing says so before there is an alarm.

**On an iPhone,** the web UI asks Safari to play alarms whatever the switch says. The native app stays silent until Apple allows critical alerts.

## On screen

- **Notifications is in the main menu for everyone.** It takes the color of the most urgent unanswered notification and counts what waits.
- **The banner belongs to the shell.** It sits over any open app and any open dialog, where the page has its own bar, and doesn't take focus or block touches beside it. It moves nothing on the page. See [the banner and toasts](#the-banner-and-toasts).
- **The value shows it too.** In Data, and later in widgets, a value with a notification takes its color and an icon.
- **Taking over the screen is for emergencies and alarms nobody answered.** It has the message, the time and the answers, large and in words. See [taking over the screen](#taking-over-the-screen).
- **A notification links to where it's dealt with:** the value in Data, the chart for an anchor or a nearby vessel, the plugin that raised it.
- **At night**, nothing flashes the whole screen. A notification is told apart by shape, position and motion as well as color, because a red notification disappears in a red theme.

### The message

A notification's message is shown word for word. The one exception is a limit saved without a message, for which Signal K makes up a sentence such as "environment.wind.angleApparent between -0.2 and 0.3", in the stored unit and without naming it. Each app writes its own sentence there, from the limit: the value's name, and the limit in the reader's units, with the side for an angle that has one. It has the decimals someone chose for the value, but isn't rounded to whole degrees by default, which would misstate when the alarm sounds.

An app does so only when the sentence is certainly the server's, which takes all three:

- It comes from the server's own handler for limits, whose source is `self.notificationhandler`.
- The stored limit has no message, and no other limit at its level has that text as its own.
- The text is exactly what the server writes for that limit.

Anything a person or a plugin wrote stays as it is.

The cases every app follows are the limits in [notifications.json](../../test/contract/notifications.json).

### The banner and toasts

Whatever needs an answer, or joins Notifications while the UI is open, also shows over the page, for whoever would see it in the list. What the boat raises is the banner, and Signal K's own business is a toast.

- **The banner covers the page's own bar,** as wide as the page beside the menu, and at the top of an open app. It is filled with the color of its priority: red for an emergency or alarm, amber for a warning and blue for an alert. In the night colors all of them are red or orange, told apart by their icons and words. It shows the icon, the message, the priority with how long ago, and its answers at the end. A message takes two lines at most, and with two the banner reaches a little below the page's own bar.
- **For its first 0.7 seconds a touch goes through it** to the page's own bar. When another notification takes its place, or the same one gets worse, a touch does nothing for as long, so nobody answers one they haven't read.

- **Alarms, emergencies and access requests stay** until someone answers on any device, or they end. The rest leave after 8 seconds, including alerts, warnings, updates and failing plugins.
- **One that stays comes back** when the app opens, or when someone leaves Notifications without having closed it, until it's answered.
- **Whoever can answer an alarm or emergency has no way to close it,** only Silence and Acknowledge, so that what each press does is clear. Someone who can't answer can close it, which gives them the page's own bar back and answers nothing. So can someone whose answer failed. The answers stay beside the x to try again, unless Signal K refused. A warning is the same once it has climbed to an alarm's sound.
- **Anyone can close the others,** which changes nothing in Notifications. One that stays is then hidden on that screen until the app is opened again, it becomes more urgent, or it is raised again, as it is when Signal K restarts.
- **Silence isn't enough.** A silenced alarm still waits for someone to acknowledge it, so its banner stays, says "Alarm · silenced", and has only Acknowledge. A warning that had climbed to an alarm's sound makes none once it is silenced, so its banner goes.
- **An alarm or emergency is answered on its banner.** An access request isn't, because it needs a permission, and a device's needs an expiration too. Its toast has no Approve or Deny.
- **Touching one opens what its row opens.** The toast for an access request opens the request in Notifications, where its choices are in view.
- **An app leaves full screen** when an alarm or emergency arrives, because an app that fills the screen covers the banner.
- **One banner at a time.** It shows the most urgent, and of two as urgent the one that sounds, and "and 2 more" leads to Notifications. One that leaves by itself waits behind one that stays, and has its 8 seconds after it.
- **Two toasts at most,** below the banner: one for those that stay and one for those that leave.
- **Of those that leave, only what is new.** What was there when the page connected isn't, and neither is what the server sends again within 5 minutes of the connection coming back. One raised while the connection was away is. One that becomes more urgent is new again.
- **A value that hovers at its limit** doesn't show again within a minute, unless it's an alarm or an emergency.
- **None while Notifications is the open page,** since everything is in view there. Opening it takes them away, and those that stay come back on leaving it, unless someone closed them first. Nothing gets one on the page it leads to either, such as an alarm on the page of its value while it can be seen there, or on another that shows the same, such as Updates for an update that failed. One that stays comes back once it can't be seen.
- **On the sign-in page too,** for someone who can see the boat without signing in.
- **Over the sign-in page that covers unsaved changes,** whatever stays shows for as long as Signal K sends it, whether or not it makes a sound. It says only "An alarm needs an answer", or "An alarm is sounding", since anyone may be looking, and how many more there are. That is so on a boat open to everyone too, which can hide some notifications from visitors. It has no answers, which need a sign-in, and leads nowhere.

### Taking over the screen

An emergency at once, and an alarm that nobody has answered for a minute, cover the whole screen in place of the banner: the menu, open dialogs and an open app too. It is the same notification with the same words and answers, so everything above holds but where it sits.

- **It is filled with its color,** except at night, when the screen stays dark and only what is on it has the color. A whole screen of color would dazzle.
- **Acknowledge is the main button,** and Silence is beside it, both with their names. Silencing an alarm brings its banner back, since it still waits for someone to acknowledge it.
- **Touching the message opens the value it's about,** and "and 2 more" opens Notifications. It isn't shown on those pages, and is back on leaving them until it is answered.
- **Someone who can't answer has an x,** and so has someone whose answer failed. The reason shows in front of it. Someone who closed the banner within the minute isn't covered later.
- **It takes no touch for its first 0.7 seconds,** and none goes through to what it covers.
- **It stays until it is answered or something more urgent comes.** Two emergencies that each repeat every second would otherwise take turns, too fast to answer either.
- **A page with unsaved changes can still ask about them.** Opening the value from there does, and the banner is back until that is answered.
- **It keeps what it covers.** The keyboard, its shortcuts and a screen reader can't reach what is behind it. When it goes, an open dialog is as it was, and so is what someone was typing and where.
- **Only the words scroll,** so the answers are in view however long the message is.
- **It doesn't depend on this device's sound,** which may be disabled. A notification that makes no sound for anyone never gets this far.
- **Toasts wait behind it,** and have their 8 seconds after it.
- **The sign-in page over unsaved changes keeps the banner.** That page names nothing and has no answers.

### Failing plugins

What Plugins marks in red is listed for admins: a plugin that reports an error, one that can't run, and an install, update or removal that failed. One whose author has given up on it isn't.

An error is listed once it has lasted a minute, so starting up and a dropped connection don't raise it. Breaks of under a minute don't end it, since a plugin that keeps trying says it's connecting in between. The minute is counted from when the page first sees the error, because the server doesn't say when it began. The others don't come and go, so they are listed at once.

- **Each problem is a row of its own,** so a plugin with a failed update and an error is listed twice, and dismissing one leaves the other.
- **Dismiss** hides it for every admin on every device, and survives a restart. The plugin stays marked in Plugins.
- **It comes back** when it's news again. For an error, that is when the plugin fails after working for 10 minutes. A new message alone doesn't bring it back, since many carry a count or a time. For a failed install, it's when another try fails.
- **Kept** in shared application data, one entry for each problem, removed when the problem is over or the plugin is uninstalled. With security disabled the server has no application data, so a dismissal is kept only where it was made.

### The list

Notifications is a page of its own. It has a place in the main menu, which a phone always shows, as [the menu's spec](navigation.md#notifications) says. It has an address, so a banner or a phone's notification can lead straight to it, and Back returns to where you were. Everything is in one list, in this order.

| Kind | Holds | Who sees it |
| --- | --- | --- |
| **The boat's** | Data notifications: those nobody has acknowledged first, then the most urgent, then the newest | Everyone |
| **Access requests** | People and devices requesting access, answered in place | Admins |
| **Signal K's own** | Updates, failing plugins, and a history plugin that isn't keeping history | Admins |

The kinds have no headings, because each row says what it is. One about the boat has the icon and name of its priority. An access request has a person or a device, what it wants, and Approve and Deny. Signal K's own have the icon their toast has: an arrow for an update, a puzzle piece for a plugin with a problem, and a clock for history. The phone apps have the same kinds in the same order, without headings. In the phone apps, a request opens a page with its answers, a restart that is waiting is the first of Signal K's own, and the device's own request for access comes after the list.

An access request is Shown until someone answers it, and Signal K's own are Shown once when they arrive. None of them climbs. An update never chimes. This is a proposed answer to the open question in [structure.md](../structure.md#open-questions) about how a dragging anchor and an available update share one place.

A device also lists the notifications that ended since it opened the page, so one that came and went isn't missed. A lasting history needs the server.

- **Only those nobody had acknowledged.** Someone has seen the others.
- **Last in the list,** dimmed, newest first, as "Alarm · ended 12 min ago". They need nothing, so they have no banner or sound and don't count in the menu.
- **One row each.** One that is raised again leaves, and has its place among those that wait. So a value that hovers at its limit has one row. One raised through the server's API has a new id each time, so it is taken for the same when its value, its source and its message are the same. So a second ship there is another notification, even at the same path.
- **Clear takes one off this device's list,** by the x, a swipe or Clear all. Nothing goes to Signal K, so anyone can. The rest leave after a day, not counting the time the device was asleep.
- **After a lost connection** one that Signal K says is over is listed as ended, without a time, unless Signal K says that someone acknowledged it. So is one that hasn't come back in 5 minutes, which is how long an instrument has to repeat itself in the rest of this design. Someone may have acknowledged that one, or cleared the first, which this device can't know. One that is raised and ends while a device is away is never known there.

## Asleep and away

A ladder worked out by each client only climbs where a client is awake. Three things reach past that.

| Route | How | Needs |
| --- | --- | --- |
| **A wired sounder** | The plugin turns on a switch the admin picked while an alarm or emergency is unanswered, and turns it off when someone answers | Nothing new. The plugin reads Signal K each time and remembers nothing |
| **The native app** | A critical alert sounds through silent mode and Focus | Push, below |
| **The installed web app** | A notification, with the phone's own sound | Push, below |

**Push** needs something on the boat to know which phones to send to. Signal K has no place for that today, and it's the one thing here that can't be done within the second rule. The proposal is to leave it for last, and until the server has a place for it, to hand off-boat delivery to a plugin that already does it, such as Alert Center or ntfy.

Who is aboard changes what's right: under way, at anchor overnight and nobody aboard are three different cases. Signal K has a place for whether the boat is under way, anchored or moored, which a plugin or the crew sets. Using it, for instance to hold alerts and warnings until morning at anchor, comes after everything else here.

## Plugins

This section is a plan for later. Nothing in it is built until this UI's own notifications work well.

### Raising a notification

Unchanged. A plugin raises a notification the way it does today, and says honestly how serious it is. The ladder decides how loud.

### Showing notifications

A small library gives a plugin what this UI uses itself:

- the active notifications, with their priority, status and attention level
- the notification for a given value, for coloring a gauge
- silence and acknowledge
- whether something else on the page already has the sound

It reads Signal K's own Notifications API and nothing of ours, so a plugin can use it whether or not this UI is installed.

- **Inside this UI**, a plugin's page learns that the shell has the banner, the list and the sound, and stays quiet.
- **On its own**, such as a mast display showing only KIP, the same library draws the banner, the list and the sound as a web component. A web component works in any framework, including the Angular that KIP, Skip and Freeboard-SK use.

A native app follows the same ladder from the same facts. The ladder is written down as a short specification with test cases, so two implementations can be checked against each other.

### Adding to notifications

A plugin can attach to notifications of a kind:

- **Actions.** Freeboard-SK's Next point and Stop on arrival, End MOB, Locate.
- **A place to open.** "Show on chart" on an anchor alarm opens Freeboard-SK there, and a marker on the chart can open the notification.

How a plugin declares these is open. The [UI host proposal](../proposals/ui-host.md#notifications) proposes a way for actions, and has none yet for opening another app at a place. The answer should follow whatever comes of Skip's widget format ([skip#744](https://github.com/halos-org/skip/issues/744)) and Plotter Extensions ([#2773](https://github.com/SignalK/signalk-server/pull/2773)).

### What it has to match

For a plugin to rely on this, it has to do what theirs does today.

| Today | Needed here |
| --- | --- |
| Freeboard-SK draws notifications on the chart and gives them actions | Positions and details on every notification, links both ways, and actions from plugins |
| Freeboard-SK raises man overboard, and shows it when the server can't be reached | Raising an emergency from the shell on every page, with the same fallback |
| KIP and Skip color gauges by notification | The notification for a value, live |
| KIP and Skip can mute each level | Sound for each level is already a setting on the value. Each device has its own volume and switch |
| Skip holds notifications steady through a reconnect | Settling in |
| All of them run on their own too | The web component |

## How it's built

- **Notifications come from the Notifications API** (server 2.28 and later), and silence, acknowledge and clear go back through it. Apps that already use it stay in step.
- **The ladder is a function**: priority, status, whether it has sound and how long it has been climbing go in, and a level comes out. It holds nothing, so it can run in a browser, a native app or the plugin and give the same answer. Each device keeps the clock beside it, which says when each climb started.
- **The plugin remembers nothing about notifications.** Its one job here is the wired sounder.
- **Nothing rewrites a notification in Signal K.** Plugins that edit `method` or `state` leave the server's own status out of step. An app that shows [its own sentence for a limit](#the-message) changes only what it shows.
- **Preferences live where Signal K keeps them.** A device's volume stays on the device. Anything a person sets for themselves goes in their application data on the server, beside their Home layout.
- **One module reads notifications**, so the proposed Alerts API ([PR 3439](https://github.com/SignalK/signalk-server/pull/3439)) can feed the same list when it lands. Both sources will exist for a long time, because limits, NMEA 2000 and existing plugins keep raising notifications.

## Stages

| Stage | Delivers | State |
| --- | --- | --- |
| **1. See them** | The Notifications page with the boat's notifications for everyone, the menu showing how many wait and how urgent they are, a mark on values in Data and on the levels that lead to them, the notification on its value's page, and acknowledge. No sound | Built |
| **2. The ladder** | [The banner and toasts](#the-banner-and-toasts) are built. The ladder and its clock are written. The web and the native apps sound by them. [Taking over the screen](#taking-over-the-screen) is built on the web, which also lists what ended since the page opened. The native apps have neither yet | Started |
| **3. Asleep and away** | The wired sounder, then notifications from the installed web app and the native app | Not started |
| **Later** | Raising man overboard from the shell, and the library, web component, actions and links for plugins | Not started |

## What needs the server

Each of these is part of the design and can't be built under the second rule. Until the server has it, the UI goes without. In the order the design needs them:

| Change | What it allows | In the proposed Alerts API |
| --- | --- | --- |
| **A created time on every notification** | A device that wakes late climbs on time | Yes |
| **Silence that ends** | [Quiet for a while](../server-issues.md#a-silenced-alarm-stays-silent), for an emergency too. Silence comes back after 2 minutes, or 30 seconds for an emergency | Yes |
| **Answers kept across a restart** | A restart at anchor doesn't sound everything again | Yes |
| **History, with who answered** | A list of what happened overnight, and how often each notification fires | Yes |
| **A wait, released** | Limits that ignore a brief dip | Merged separately ([#3367](https://github.com/SignalK/signalk-server/pull/3367)) |
| **A margin on limits** | A value hovering at a limit gives one notification | No |
| **A notification for lost data** | A dead depth sounder is a warning | Close: it marks a notification whose source went quiet |
| **Ladder settings for each notification** | An admin changes where one notification starts and how fast it climbs | No |
| **Silence for people who can't write** | A display that isn't signed in can stop a siren ([#2528](https://github.com/SignalK/signalk-server/issues/2528)) | Not checked |
| **Where to send push** | Reaching a phone that is asleep or ashore | No |
| **Today's notifications in the Alerts API** | Limits, NMEA 2000 and existing plugins get everything above | No. It leaves them in `notifications.*` |

Most of the list is in the Alerts API, for notifications raised through it. The last row matters most: without it, the notifications a boat has today get none of the rest.

## Limits

- **A late device climbs late** for notifications from sources that repeat, as in [The clock](#the-clock). So does one that opens after a value has moved between two limits of the same priority, because the server gives the second one a new time.
- **A dropped connection can make a climb start late.** When a value moves between two limits, or hovers at one, while the connection is down, its notification looks the same as one raised again.
- **Changing a value's settings raises its notification again** with a new time, on the server's side. A device that opens later, or was away for the change, starts the climb from then.
- **A device whose own clock is set back while the page is open** gets no louder until the time has caught up. What sounds at once still does.
- **A boat's clock that is set while a device is connected** throws off the start of whatever is raised after, since the device only hears the server's time when it connects. If the clock was fast, it can start at its loudest.
- **A boat's clock that is set after a notification was raised** can make its climb start early, at its loudest, or late. The notification carries the old time, and the server says its own only when the connection opens.
- **A created time can make a climb start early** on a device that opens after the priority rose, since it says only when the notification was first raised.
- **An alarm can arrive without sound after [a warning that was silenced or acknowledged](../server-issues.md#an-answered-warning-can-take-the-sound-off-the-alarm-after-it),** from a plugin that copies the method of the notification it replaces, as the Anchor Alarm plugin does. It looks the same as one whose sound an admin disabled, so it stops at Shown.
- **Silence has no end.** Until the server times it, a silenced notification stays quiet until it ends or gets more urgent, whether or not anyone acknowledges it.
- **A value that hovers at its limit sounds again** each time it comes back, even just after someone silenced or acknowledged it, since Signal K takes it for a new notification.
- **A device that can't answer can't stop one alarm.** Someone who isn't signed in, or can only view, can disable all sound in Settings, emergencies included. Closing its banner leaves the sound on. The sign-in page that covers unsaved changes doesn't lead there, so its sound lasts until someone signs in, leaves the page or answers elsewhere.
- **An answer can meet an alarm that has just got worse.** Signal K keeps the same ID and answers whatever the notification is by then, so one on its way when an alarm becomes an emergency answers the emergency.
- **A restart forgets every answer.** Notifications that were acknowledged sound again on every device.
- **Clear can meet a notification that has just got worse.** Signal K clears one that nobody has acknowledged, so the UI asks for its state right before, and clears it only if it is still the one that was acknowledged. A change in the moment between the two is still cleared.
- **A row can still move under a finger** when another device answers or a notification arrives or ends, and a press meant for something else can then clear it. The x waits only after it appears and after an answer on its own device.
- **Two notifications raised through the API at one path show as one,** the later, because Signal K keeps one value for a path and source. Clearing it takes the row away while the other is still active in the server. So does the end of the earlier one, though the later still waits for someone.
- **A browser can't be relied on to wake anyone.** A sleeping tablet or a phone on silent plays nothing. The wired sounder is the dependable route until push exists.
- **Whether the sounds are heard over an engine, or wake anyone, is untested.** Both have to be tried on a boat.
- **An acknowledge doesn't reach NMEA 2000 devices.** The chart plotter that raised a notification keeps sounding. The Alarm Silencer plugin sends it back today.
- **A recovered plugin is only noticed while an admin has the UI open.** A dismissed failure can stay hidden through a recovery, or another failed install, that nobody saw. The 10 minutes start again when the connection drops.
- **With security disabled, a dismissed plugin is hidden only where it was dismissed.**
- **With the server's notification handling disabled**, notifications carry nothing to answer with, so they are listed without answers, and only disabling sound in Settings stops them. Saying so, with a link to the setting, is still to do.

## Open decisions

| Decision | Proposal |
| --- | --- |
| Where the ladder's times are set | Fixed to begin with. Later, one set for the boat in application data, the way unit preferences are kept |
| What a late device does when it can't tell how old a notification is | Count from when it first saw it. The other choice, assuming it's old, makes a tablet sound the moment it wakes |
| Whether an alarm starts at full volume or builds | Decided: it builds, in what it plays more than in volume |
| Phones off the boat | Hand over to a plugin that already delivers, before asking the server for a place to keep phones |
| The oldest server supported | 2.28, the first with silence and acknowledge |
| When to raise the server changes | With the design for stage 2, on the Alerts API pull request, while its shape is still open |
| When to show Hat Labs, KIP and Freeboard-SK | Before the library's shape is fixed, which is after stage 3 |
