# Notifications

What does Signal K do with notifications, and how do ships, aircraft and hospitals handle theirs? It says "alert" for any of them, as most of its sources do.

- **Examined:** source code and documents, on 2026-12-21. How a notification is cleared was read again on 2026-12-30. Nothing was run.
- **Versions:** signalk-server 2.38.2, the released one. The versions of Freeboard-SK, Skip and Alert Center are beside what they do. KIP's wasn't recorded.
- **Informs:** [the notifications spec](../../specs/notifications.md)

"Inference" marks my reading of the evidence.

## Summary

- **Every app builds its own.** Freeboard-SK, KIP, Skip, Instrumentpanel, WilhelmSK, Alert Center, Notification Player and Hat Labs' alert console each have a list, a badge and usually a sound. On a boat running two of them in one browser, both sound.
- **Sound has two settings: off, and a loop.** KIP and Skip loop an MP3 for each level. Freeboard-SK loops a siren for alarm and emergency and plays one ding for the rest. None has a volume control, a soft start or a step in between.
- **Nothing uses time.** No app delays an alert, repeats a quiet one, or raises its voice when nobody answers. The only timed escalation in the ecosystem is in the proposed Alerts API (a warning becomes an alarm after 300 seconds) and in the Dead Man's Switch plugin.
- **The server shares silence and acknowledge between devices, and nothing else.** It keeps alerts in memory, so a restart forgets what was acknowledged. It has no history, no timed silence, no snooze and no record of who acted.
- **Other fields have worked on this for decades.** Ship bridges, aircraft, hospitals and process plants all separate how serious a condition is from how hard the system is trying to get attention, and all climb in steps when nobody responds.

## What Signal K provides

### The model

A notification is a value at `notifications.<path>` with a `state`, a `message` and a `method`. The states are nominal, normal, alert, warn, alarm and emergency. The method is any of `visual` and `sound`. The specification describes alert as "should be known", warn as "may require attention", alarm as "requires immediate attention" and emergency as "immediate danger to life or vessel".

Ten names are reserved for emergencies: mob, fire, sinking, flooding, collision, grounding, listing, adrift, piracy and abandon.

### Alarm limits

The server turns a value's limits (`meta.zones`) into notifications itself, for numeric values on your own boat (`src/zones.ts`).

- A level with no method set alerts on screen only. The specification says alarm and emergency default to sound as well, so a limit set by hand in a file can be silent when its author expected a siren.
- There is no hysteresis and no repeat. A value that hovers at a limit raises and clears over and over.
- A wait before alerting ([#3367](https://github.com/SignalK/signalk-server/pull/3367)) is merged and not in 2.38.2. This UI's limit editor offers the field only on a server newer than that.
- Data that stops arriving raises nothing.

### The Notifications API

`/signalk/v2/api/notifications` lists, raises, updates and clears notifications, and has `silence`, `acknowledge`, `silenceAll`, `acknowledgeAll` and `mob`. The actions arrived in 2.28.0.

- Each notification carries a `status`: silenced, acknowledged, when, and whether each action is allowed. It travels in ordinary deltas, so every client sees the same thing.
- **Silence** removes `sound` from the method. It never expires. Emergencies can't be silenced.
- **Acknowledge** empties the method, or leaves `visual` for an emergency. The state stays.
- A rise in severity resets both.
- **There is no reliable "raised at".** An alert carries the time of its source's last update. A limit reports once, when the value changes level, so its time is when it got there. A source that repeats its alert refreshes the time on every repeat. Silence and acknowledge set the time to now. A `createdAt` is added only to alerts raised through the API that ask for one, and to emergencies raised through it (`src/api/notifications/alarm.ts`, `notificationManager.ts` and `src/zones.ts` at 2.38.0).
- Only notifications raised through the API can be cleared, and `status.canClear` says which. Clearing one sets its state to normal. Both are in every server since 2.21.0.
- Ids are made at startup and held in memory. A restart changes them and forgets every silence and acknowledge.
- An alert is identified by context, path and source, so two sources reporting the same thing give two alerts.
- Writes need a user who can write. Someone signed out, or read-only, can't silence anything ([#2528](https://github.com/SignalK/signalk-server/issues/2528)). On a display that isn't signed in, a man-overboard siren can't be stopped ([freeboard-sk#1291](https://github.com/SignalK/freeboard-sk/issues/1291)).
- With `manageNotifications` off, the actions answer 501 and limits raise nothing.

### NMEA 2000

Alert messages (PGN 126983 and 126985) become `notifications.nmea.*`, with emergency alarm, alarm, warning and caution mapped to emergency, alarm, warn and alert. Engine status bits (127489) become `notifications.propulsion.*`, all at alarm. An acknowledge in Signal K is not sent back to the device; the Alarm Silencer plugin does that. Engine status repeats are a known source of noise ([#3130](https://github.com/SignalK/signalk-server/issues/3130)).

### The proposed Alerts API

[PR 3439](https://github.com/SignalK/signalk-server/pull/3439) is open and mergeable, with no approval and no date. It follows IMO bridge alert management.

| | Released notifications | Proposed alerts |
| --- | --- | --- |
| Where | `notifications.*` | `alerts.*` |
| Levels | alert, warn, alarm, emergency | caution, warning, alarm, emergency |
| Lifecycle | Silenced and acknowledged flags | Unacknowledged, acknowledged, back to normal and unacknowledged, normal |
| Silence | For good | 120 seconds, 30 for an emergency |
| Nobody answers | Nothing | A warning becomes an alarm after 300 seconds |
| History | None | 90 days, with who acted |
| Kept across a restart | No | Yes |
| Acknowledge all | Yes | No, on purpose |

It does not bridge the two trees. Limits, NMEA 2000 and every existing plugin keep raising `notifications.*`, and existing apps don't see `alerts.*` until they adopt it. It has no snooze. **Inference:** build on its shape (level separate from lifecycle, timed silence, who acted, history) behind an adapter, and expect both trees for a long time.

## What the apps do

| | Freeboard-SK 3.6 | KIP | Skip 1.6 | Alert Center 0.11 |
| --- | --- | --- | --- | --- |
| Reads | v2 API only | `notifications.*`; the v2 API on its newest branch | `notifications.*` | Both trees |
| On screen | Cards and rows over the chart, by level and type. No modal | A list in a side panel, in arrival order. A floating count | A bell with a count, and a list | An inbox, with history |
| Motion | The Alarms button pulses | Alarm and emergency blink | Alarm and emergency blink | Not checked |
| Sound | A looped siren for alarm and emergency, one ding below | A looped MP3 for each level, highest only | The same | On-board speech and sound through another service |
| Volume | None | None | None | Not checked |
| Blocked audio | A "Web Audio off" button | A toast | Unlocks on the first touch | Does not apply |
| Silence | Server | Rewrites `method` | Rewrites `method` | Server |
| Acknowledge | Server | Newest branch only | None | Server |
| Wait, repeat, escalate | None | None | None | Wait and repeat for deliveries. No chain |
| Snooze | None | A mute until reload | A mute until reload | Everything, emergencies included, up to 8 hours |
| History | None | None | None | Yes, its own database |
| Sends off the boat | No | No | No | ntfy, PagerDuty, Discord, Telegram, Pushover |

### Things worth keeping

- **Freeboard-SK shows alerts where they are.** Man overboard, the anchor circle and closest approach are drawn on the chart, and an alert can carry actions: Next point, Stop, End MOB, Locate.
- **Freeboard-SK sorts by what the alert is, not only its level.** Depth, anchor and closest approach stay small until they reach alarm.
- **KIP and Skip color the value itself.** A gauge takes the color of its alert, which tells you what is wrong without opening anything.
- **Skip holds alerts steady through a reconnect**, so a dropped connection doesn't restart every tone.
- **Alert Center separates delivery from the alert**, with a queue that survives being offline, quiet hours by service, and a snooze that can apply only at anchor or moored.
- **The alert console says when an acknowledge is local**, on a display that can't reach the server.

### What people ask to improve

- Acknowledged alerts come back ([Kip#282](https://github.com/SK-Addons/Kip/issues/282), [Kip#317](https://github.com/SK-Addons/Kip/issues/317)).
- Stale alarms after a restart, with actions that fail ([freeboard-sk#1327](https://github.com/SignalK/freeboard-sk/issues/1327), [skip#151](https://github.com/halos-org/skip/issues/151)).
- A reconnect restarts the tone ([skip#275](https://github.com/halos-org/skip/issues/275)).
- A looping sound shows up as a media player on Android ([skip#479](https://github.com/halos-org/skip/issues/479)).
- An anchor alarm raised again on every check flooded a relay ([freeboard-sk#122](https://github.com/SignalK/freeboard-sk/issues/122)).
- Apps disagree on paths, so they miss each other's alarms ([freeboard-sk#261](https://github.com/SignalK/freeboard-sk/issues/261)).
- Connection messages are too noisy ([Kip#730](https://github.com/SK-Addons/Kip/issues/730)).

### Behavior to allow for

Read, not reproduced.

- KIP and Skip mute warn by default and leave alert audible, so the lower level sounds and the higher one doesn't.
- KIP and Skip show an emergency in the normal color on some widgets ([skip#752](https://github.com/halos-org/skip/issues/752)).
- The Anchor Alarm plugin copies the current method when it raises the level. After someone silences a warning, the alarm that follows may be silent too.
- Core limits and the Zones plugin can both raise an alert for one value.
- Plugins that rewrite `method` or `state` directly leave the server's `status` out of step.

## Plugins

Signal K's catalog has about 60 alert packages, mostly ways to deliver one.

| Plugin | What it adds |
| --- | --- |
| Anchor Alarm | A wait before the alarm, a warning at a share of the radius, an alarm when position is lost |
| Hoeken's Anchor Alarm | Running the engine silences the alarm |
| Notification Player | A sound or speech for each level or path, played by the server or the browser. Alarm and emergency loop. Everything can be turned off for up to 8 hours |
| Alarm Silencer | Sends silence back to NMEA 2000 and Raymarine devices |
| Push Notifications, for WilhelmSK | iOS critical alerts for alarm and emergency, repeated until silenced |
| ntfy | A cooldown for each path that a rise in level bypasses |
| Dead Man's Switch | Climbs alert, warn, alarm, emergency on timers until someone checks in |
| Alert Rules, from Hat Labs | Rules with a duration, hysteresis and up to four steps |

## How other fields do it

### Ships

IMO's bridge alert management ([MSC.302(87)](https://wwwcdn.imo.org/localresources/en/KnowledgeCentre/IndexofIMOResolutions/MSCResolutions/MSC.302(87).pdf)) has four priorities.

| Priority | Means | Signals |
| --- | --- | --- |
| Emergency alarm | Immediate danger to life or the ship | Its own rules |
| Alarm | Immediate attention and action | Flashing, with sound until acknowledged |
| Warning | Immediate attention, not yet hazardous | Flashing, with a momentary sound |
| Caution | Awareness | Steady, silent, removes itself |

- **Silence is not acknowledge.** Silence is temporary: the sound starts again after 30 seconds. An acknowledged alert stays on screen, steady, until the condition ends.
- **A warning nobody acknowledges repeats or becomes an alarm** within 5 minutes.
- **One situation, one alert.** Alerts are acknowledged one at a time.
- **Losing contact with a source is itself a warning.**
- The IEC's [guide for mariners](https://assets.iec.ch/public/tc80/Supporting%20Document%20Bridge%20Alert%20Management%20for%20mariners%20V4.pdf) gives the sounds: three short signals every 7 to 10 seconds for an alarm, two for a warning, none for a caution. Only the highest unacknowledged priority sounds.

The bridge watch alarm ([MSC.128(75)](https://puc.overheid.nl/nsi/doc/PUC_2557_14/1/)) is the closest thing to a ladder. After a quiet period it shows a flashing light. Fifteen seconds later it sounds on the bridge, "intended to alert, but not to startle". Fifteen seconds after that it sounds for the backup officer, and 90 seconds later for more of the crew.

### Chart plotters

Raymarine sounds both its red and amber alarms until acknowledged, on every display. B&G's Zeus 3S manual says there is "no time-out on a message or the siren". Garmin has one switch for every audible alarm. Victron's online portal has the best controls found: hysteresis and a wait, explicitly to avoid nuisance alarms such as a tank dipping, and a notice when things recover. More is in [marine displays](../comparable-products/marine-displays.md). **Inference:** the complaint that alerts are loud and sudden fits these designs. Several levels share one behavior, sound is on or off, and time plays no part.

### Process plants

From secondary summaries of ISA-18.2 and EEMUA 191, which are paywalled.

- An alarm needs a timely response. If nothing needs doing, it isn't one.
- Priority comes from how bad the consequence is and how long there is to respond.
- About one alarm every ten minutes is manageable. Most should be low priority: about 80% low, 15% medium, 5% high.
- A deadband and a wait before alerting are the first tools. Starting points are a 5% deadband and 60 seconds for a level, 1% and 60 seconds for a temperature.
- **Shelving** hides an alarm for a set time, visibly, and it comes back on its own.

### Aircraft

- Three levels: warning (act now), caution (know now, act later), advisory (know) ([14 CFR 25.1322](https://www.ecfr.gov/current/title-14/chapter-I/subchapter-C/part-25/subpart-F/subject-group-ECFR3043e8882f16d6e/section-25.1322)).
- The FAA's guidance ([AC 25.1322-1](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_25.1322-1.pdf)) recommends ramping the start and end of a sound "to avoid startling the flightcrew".
- Alerts are held back during phases where they would distract, such as the takeoff roll.

### Hospitals and hearing

- The medical alarm standard ([IEC 60601-1-8](https://cdn.standards.iteh.ai/samples/59935/58e3f4a16b774421af85d948685a6ae9/IEC-60601-1-8-2006-Amd-1-2012.pdf)) lets a low-priority alarm stay silent, as long as it escalates when nobody checks. It gives rising volume as an example.
- Between 72% and 99% of clinical alarms are reported false. In one study a 14 second wait removed half of the ineffective ones.
- Patterson's work for the UK aviation authority calls abrupt onsets "never justified" and ties startle to how fast a sound rises ([report](https://www.pdn.cam.ac.uk/system/files/documents/AuditoryWarningSystems_CAA82017.pdf)).
- Urgency is not only loudness. Pitch, speed, rhythm and harmonics each change how urgent a sound feels ([Edworthy, 1991](https://journals.sagepub.com/doi/10.1177/001872089103300206)).
- A low, harmonically rich tone wakes sleepers better than a high beep: a 520 Hz square wave woke 92% of hard-of-hearing adults, against 56% for a 3100 Hz tone ([study](https://vuir.vu.edu.au/682/1/hardofhearing%26alarms.pdf)).

### Consumer products

- **Nest Protect** gives a spoken "heads-up" before the full alarm, and skips it when smoke rises too fast.
- **PagerDuty** notifies, waits, then escalates to the next person, and stops when someone acknowledges. Low-urgency incidents never escalate.
- **iOS** has four interruption levels: passive, active, time-sensitive and critical. Critical needs Apple's permission, so a web page can't override the silent switch.
- **Smoke alarms** hush for up to 15 minutes and come back if the smoke does.

## What could not be found

- Evidence for a sound that grows over several seconds. The guidance on ramps is about milliseconds. A slow rise is a hypothesis to test on a boat.
- The text of IEC 62923, IEC 62288, ISA-18.2 and EEMUA 191, which are paywalled.
- Victron's buzzer behavior, and vendor silence durations.
- Whether a web page can keep sounding on a phone whose screen is off. It needs testing on real devices.
