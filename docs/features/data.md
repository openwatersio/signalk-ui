# Data

Everything the boat reports, by path, and the data of other vessels. Where it is and how someone moves around it is in [structure.md](../structure.md#data).

## Live values

Values change as they arrive, redrawn up to twice a second. The list of other vessels redraws every 2 seconds, because a busy harbor has hundreds. Signal K sends them only while a page is reading them: the boat's data, the list of vessels, and each vessel that has been opened, until someone leaves Data.

A value shows as timed out only when the server says so, using the timeout set for that path.

## Pausing

**Pause**, in the More menu of every Data page, holds the values still so someone can read, compare or write them down. It's in the menu because it is seldom needed. **Resume** is in the notice that shows while paused, one tap away.

The risk is that someone takes an old depth for the depth now. While paused, a notice under the bar says when the values are from and how long ago that was. It stays in view as the page scrolls, on every page of Data. How long ago a source was heard keeps counting too, so a held value never says "just now" for long.

| While paused | What happens |
| --- | --- |
| A value's own page, going up and down levels | Everything shows the moment of the pause |
| Search and the source filter | They narrow the held values |
| A value or vessel arrives | It shows after resuming |
| A value times out, or a vessel is no longer heard | It stays as it was until resuming |
| Another vessel is opened | Its data is only read once it's open, so it is held from then, and the notice gives its time as well: "TEST FERRY as of 14:35:10 · 2 min ago" |
| A name, unit or alarm limit changes | It shows at once. Only values are held |
| A notification is raised or answered | It shows at once, on the bell, on rows and on the value's page. Alarms never wait |
| The connection is lost | The held values stay, with the usual notice that Signal K can't be reached. A vessel that isn't held yet waits for the connection, because what is left of its data is old. Pause can't be pressed until what's shown is current again |
| Leaving Data, or reloading | It resumes. Coming back always shows live values |

Settings and the page of a device are outside Data, so opening one resumes too. The stock Data Browser remembers a pause in the browser. This UI doesn't, because on a shared tablet the next person to open Data didn't pause it.

Pausing is for one screen. It changes nothing on the server or on other devices, and Signal K keeps sending in the background, so resuming is immediate.
