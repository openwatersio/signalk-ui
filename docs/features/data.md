# Data

Everything the boat reports, by path, and the data of other vessels. Where it is and how someone moves around it is in [structure.md](../structure.md#data).

The stock Data Browser is a table of Signal K paths. Here people browse data the way they browse settings on a phone, one level at a time, with names in plain words and values in the units they chose.

## Browsing

A phone shows one level at a time, and a wider screen shows several side by side. A value's page has its reading, its alarm limits, where it comes from and its settings.

<img src="../screenshots/data.png" alt="Data in dark colors, in three columns: groups, the wind values, and apparent wind speed with its alarm limits and source" width="800">

An angle to one side of the boat, such as a wind or rudder angle, has a chevron on that side in place of a minus sign. That goes by its gauge range, in the value's settings: one that runs either side of zero is to port or starboard.

Courses, headings and bearings are in whole degrees. For decimals, choose Decimal places in the value's settings, and the value has them on every screen. Servers before 2.32 can't say which decimals someone chose, so angles there show the one decimal the server sends. Alarm limits don't use the whole-degree default, so they aren't rounded.

A value in parts, such as the current's drift and set, shows each part in the units you prefer for that kind of value.

A [notification](notifications.md) marks the value it's about and the levels that lead to it, until someone acknowledges it. One about part of a value is on that value. When nothing reports that value, it still has a row, with a dash for its reading, and its page shows the notification.

Search and the source filter narrow what is shown without leaving the page, and a level is marked only when it leads to a notification that is still shown. Search finds a value by its name, its short or long name, its path or its description. Other vessels on AIS are at the end of the first level, nearest first, and each opens into its own data.

## Alarm limits

An alarm limit is added on the page of the value it watches. In the stock admin UI it is a zone, on the Metadata page. The limit says when to raise an alarm, how serious it is and what to tell the crew. When a value passes one, it shows in [Notifications](notifications.md). Limits are kept in Signal K, so other apps follow them too.

A level's first limit on a value starts with both **Sound** and **On screen** on, and either can be disabled. Normal starts without sound. Signal K keeps that choice for each level on a value, so another limit at the same level shares it.

<img src="../screenshots/data-alarm-limit.png" alt="A new alarm limit for depth below transducer" width="800">

## Live values

Values change as they arrive, redrawn up to twice a second. The list of other vessels redraws every 2 seconds, because a busy harbor has hundreds. Signal K sends them only while a page is reading them: the boat's data, the list of vessels, and each vessel that has been opened, until someone leaves Data.

A value shows as timed out only when the server says so, using the timeout set for that path.

## Pausing

**Pause**, in the More menu of every Data page, holds the values still so someone can read, compare or write them down. It's in the menu because it is seldom needed. While paused, **Resume** is in the bar beside the menu, on every page of Data.

People pause to stop things moving, so pausing adds nothing else to the page and moves nothing on it. The Resume button is what says that Data is paused, and it stays in view as the page scrolls. How long ago a source was heard keeps counting on a value's page, so a held value never says "just now" for long.

| While paused | What happens |
| --- | --- |
| A value's own page, going up and down levels | Everything shows the moment of the pause |
| Search and the source filter | They narrow the held values |
| A value or vessel arrives | It shows after resuming |
| A value times out, or a vessel is no longer heard | It stays as it was until resuming |
| Another vessel is opened | It is held from the moment it's opened, even if it was also open before the pause. Only your own boat, the vessel in view and the list are held when Pause is pressed |
| A name, unit or alarm limit changes | It shows at once. Only values are held |
| A notification is raised or answered | It shows at once, on the bell, on rows and on the value's page. Alarms never wait |
| The connection is lost | The held values stay, with the usual notice that Signal K can't be reached. A vessel that isn't held yet waits for the connection, because what is left of its data is old. Pause can't be pressed until what's shown is current again |
| Leaving Data, or reloading | It resumes. Coming back always shows live values |

Settings and the page of a device are outside Data, so opening one resumes too. The stock Data Browser remembers a pause in the browser. This UI doesn't, because on a shared tablet the next person to open Data didn't pause it.

Pausing is for one screen. It changes nothing on the server or on other devices, and Signal K keeps sending in the background, so resuming is immediate.
