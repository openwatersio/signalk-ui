# What the pages cost the browser

Research for a report from someone using the UI: "is it just me, or is the current signalk-ui turning my laptop into a space heater?" The report names no browser, page or boat. This asks what each page costs while a boat streams to it, where the cost comes from, and how to keep it down.

Measured 2026-12-31, on the 0.3.1 release and on `main` of that day (0e95c42), with [`npm run perf`](../../scripts/perf.mjs).

## Summary

- A dashboard with bars costs a third of a processor core. Most of that is one thing: a bar's fill eases to each new level for 500 ms, live data is drawn every 500 ms, so the fill never rests, and because it eases its size the page is laid out for every frame.
- Home and Data cost 5 to 11% of a core before they draw anything, because they ask Signal K for every value of the boat and are sent every update.
- On 0.3.1, for an admin, every page costs another 10 to 13% of a core while a plugin or connection says how it is doing once a second, and the page can't answer a tap for a tenth of a second each time. The list of every plugin, the store's included, is made again for each of those. `main` makes it once (64746fd), and the cost is gone.
- Drawing live values with React is not a cause. That takes under 1% of a core.
- 0.3.1 and `main` cost the same.
- The Data page costs a third of what the stock admin UI's Data Browser does on the same stream.

## Method

A local Signal K server, version 2.38, runs a plugin that plays a busy boat: about 140 paths on the own vessel, each at the rate an NMEA 2000 network sends it (heading, position, wind and attitude ten times a second, engines four times, electrical once), and 60 other vessels. The server's sample NMEA 0183 data plays as well. A page that follows the boat receives 364 stream messages a second, 111 kB. The plugin also says how many readings it has sent, once a second, as plugins that forward or log data do; `--no-status` leaves that out. The server has 13 plugins and the store lists 782 packages. The page is signed in as an admin, or with `--crew` as someone who can only read.

Each page is opened in a window of 1440 by 800 at twice the density, left for 10 seconds, and measured for 30. The figure is the CPU time of every process the browser has (the page, graphics, network and the browser itself) as a share of one core. In Chromium the page also says how busy its main thread was, how many times it laid out the page and worked out styles, and each stretch of 50 ms or more in which it could not answer a tap. Chromium 1260 and WebKit 2413 were used as Playwright ships them, the second standing in for Safari. The UI is a production build. The machine is an Apple silicon desktop Mac.

The script also counts React commits and which components rendered, with `--renders`. Two things were used for the questions below that the script doesn't keep: a CPU profile of the page's main thread, and a rewrite of the page's subscription on its way to the server.

### How far to trust the figures

- Two identical runs can differ by a factor of two in CPU time on this machine. An empty Home on 0.3.1 measured 5.4, 5.5 and then 10.9, and on `main` 10.5 to 10.8, in the order the runs were made. The work done was the same each time. The likely reason is that macOS moves a window nobody is looking at between its faster and slower cores.
- The counts do not vary: 76 layouts a second in every run of the same page, 1,155 and 1,156 component renders a second on the two versions.
- Graphics work is counted only as the CPU time of the graphics process. What the graphics chip itself draws is not measured.
- 30% of a core is little on this machine. On a fanless or older laptop it is heat and a short battery.

## What each page costs

CPU time as a percent of one core, `main`, Chromium, with no plugin saying how it is doing. A range is the lowest and highest of several runs.

| Page | CPU | Layouts a second | Messages a second |
| --- | --- | --- | --- |
| Home as a new boat gets it: photo, starter widgets, apps | 12.1 | 2 | 364 |
| Home, 24 widgets, photo background | 32 to 38 | 76 | 364 |
| Home, 24 widgets, no background | 25 to 28 | 76 | 364 |
| Home, one Number widget | 10.4 | 2 | 364 |
| Home, no widgets | 10.5 to 10.8 | 2 | 364 |
| Home, three graphs and three numbers | 12.3 | 2 | 364 |
| Data | 10.7 | 2 | 392 |
| One value's page | 10.2 | 2 | 392 |
| Notifications | 1.5 | 0 | 1 |
| Settings | 1.4 | 0 | 1 |
| Plugins | 1.5 | 0 | 1 |
| Stock admin UI, Data Browser | 30.9 | 3 | 419 |
| Stock admin UI, dashboard | 6.0 | 8 | 1 |

The 24 widgets are 8 numbers, 4 gauges, 4 batteries, 4 tanks, 2 engines and 2 levels. Ten of them have a bar.

The Data Browser's main thread is busy 17.7% of the time, and this UI's Data page 2.5%.

On WebKit: Home as a new boat gets it 14.5, 24 widgets with the photo 36.5 and without 21.6, Home with no widgets 6.4, Data 28.8 with the photo and 15.0 without, Settings 0.7.

### With a plugin saying how it is doing

One status a second from one plugin, signed in as an admin. Chromium, one run each. The first two columns are `main` at 0e95c42, which is 0.3.1 in this, and the third is `main` at 64746fd. These runs measured Home and Data higher than the table above throughout, which is the variation described under the method; the difference between the columns is the cost.

| Page | No status | A status a second | A status a second, 64746fd |
| --- | --- | --- | --- |
| Home as a new boat gets it | 12.9 | 22.3 | 12.0 |
| Home, 24 widgets, photo background | 37.8 | 44.0 | 38.1 |
| Data | 12.5 | 22.1 | 11.8 |
| Plugins | 1.9 | 15.2 | 2.6 |
| Settings | 1.9 | 14.2 | 2.1 |

At 0e95c42 the page was held up once a second, for 97 to 119 ms, and never without statuses. At 64746fd it is never held up for 50 ms or more. Signed in as someone who can only read, with the statuses coming, Home costs 12.8, Data 13.0 and Plugins 1.8 at 0e95c42, the same as with none.

At 64746fd the pages that list the store still do some work for each status: Add costs 3.2 with statuses and 2.1 without, and the list of everything in the store, 782 rows, 6.8 and 2.1. Neither holds the page up.

### 0.3.1 against main

| Page | 0.3.1 | main |
| --- | --- | --- |
| Home, 24 widgets, photo | 31.8 to 38.0 | 32 to 38 |
| Home, 24 widgets, no background | 15.9 to 28.6 | 25 to 28 |
| Home, no widgets | 5.4 to 10.9 | 10.5 to 10.8 |
| Data | 9.9 | 10.7 |
| Component renders a second, 24 widgets | 1,156 | 1,155 |
| Layouts a second, 24 widgets | 76 | 76 |

The spread within 0.3.1 is the factor of two described above. Nothing in the counts sets the two apart.

## Where it goes

### A bar that never rests

A level's fill eased its width or height over 500 ms. Live data is drawn at most every 500 ms, and on a boat that is underway nearly every reading differs from the last. So the fill was always on its way somewhere. Easing a size makes the browser lay the page out and paint it for every frame.

| 24 widgets | With the photo | Without |
| --- | --- | --- |
| As it is | 32 to 38 | 25 to 28 |
| The fill's easing turned off | | 11.2 |
| Every transition turned off | 15.6 | 11.3 |
| Only the number's size easing turned off | | 25.3 |

Layouts fall from 76 a second to 18. The number's own easing costs nothing, since it only runs when a number gets shorter.

Moving the fill instead of resizing it, still over 500 ms, takes the layouts away and saves most of the cost on WebKit (36.5 to 20.0 with the photo), but little in Chromium (34.7), which still draws the frame sixty times a second. Moving it over 200 ms leaves it at rest for most of each half second: 22.5 with the photo and 17.4 without in Chromium, 20.5 and 20.2 on WebKit.

### Every value, every update

Home and Data subscribe to `*` on the own vessel with the policy `instant`, and receive one message for each value each time it is reported: 364 a second from this boat, whatever is on the page. A Home with no widgets costs 10.5, and 1.5 when the stream is cut off. Applying the messages takes the page's JavaScript under 1% of a core. The rest is the browser receiving them and handing them to the page.

With the subscription rewritten on its way to the server, to ask only for the paths the widgets show:

| Home | Messages a second | CPU |
| --- | --- | --- |
| No widgets | 1 | 1.8 |
| One Number | 16 | 5.7 |
| One Number, at most one message every 500 ms for a path | 3 | 3.3 |
| 24 widgets, the same, transitions off | 95 | 10.3 |

These pass through the test's own relay, which costs something too, so the page alone would be lower. The 24 widgets show the boat's fastest values, which is why they still get 95.

### The list of plugins, made again for every status

The server tells every page each time a plugin or a connection says how it is doing. A plugin that reports a count does that every second. The UI keeps what each plugin last said beside the list of plugins. In 0.3.1, `usePlugins` makes the whole list again from the installed plugins, the web apps and everything the store offers whenever any of the four changes: 782 packages here, merged, named and sorted, to change one line of one plugin. Each part of the page that reads the list makes its own. For an admin that is every page: the bar that says a restart is waiting reads it twice, the watch for failing plugins once, and the count of notifications twice more. Someone who isn't an admin is sent the statuses too, but has no list of plugins and none of those parts, and pays nothing.

It takes 100 to 120 ms of the page's main thread each time on this machine, in one piece. Someone with this on a Windows laptop in Chrome measured 350 to 440 ms each and 66% of a core on Data.

On `main`, [`usePlugins`](../../src/plugins/usePlugins.ts) makes the list once for everything on the page, and a status changes only the plugins that have one. What is left is on the pages that list the store, which rank it and draw their rows again for each status.

The server sends a status only when a plugin or connection reports one. A boat with nothing that reports every second doesn't pay this, and a test boat whose plugin stays silent doesn't show it.

### A photo blurred again and again

Behind a page of words the background photo is blurred with a filter. Chromium blurs it once. WebKit blurs it again whenever the page above it is drawn, and the Data page is drawn twice a second: 28.8 with the photo, 15.0 with no background, 14.7 with the photo left sharp. Pages that don't follow the boat are not affected.

### Smaller costs

- **Glass over a page that moves.** While the bar was moving, the photo added about 9 points to a dashboard in Chromium, and the blur behind the menu and buttons was 6 of them. With the bar at rest the photo adds 4 and the glass 1.6.
- **Text fitted to its tile is measured on every draw.** A name or a line with several wordings is tried in the page until one fits, each time its text changes. That is 18 layouts and about 180 style passes a second on 24 widgets, 1 to 2 points.
- **One value draws all of Home again.** Every 500 ms the whole page renders: 3 commits and 1,155 component renders a second with 24 widgets, among them 49 closed menus and the closed dialogs. It costs well under 1% of a core here. A slow tablet may tell another story, and none was measured.

### What is not a cause

- **Timers and animation loops.** None runs on. The ones there are tick every second or slower, or end.
- **The graph.** Three graphs and three numbers cost 12.3, which is what a Home with no widgets and the same stream costs. What a graph keeps of the past is at most a week of 30 second steps for each line.
- **Growth.** Over five minutes each on 24 widgets, on Data and on the graphs, the memory in use, the number of elements and the number of listeners ended where they began.

### Not measured

- **A tab in the background.** The browsers would not report a page as hidden on a machine with no screen. Nothing in the code stops when the page is hidden, apart from the alarm sounds, so a hidden Home goes on receiving and applying the whole stream. Drawing stops in a hidden tab, so the cost should be near that of a Home with no widgets. That is reasoning and not a measurement.
- Safari itself, Firefox, a phone, a tablet, and a slow computer.

## What follows

In the order of what each saves:

1. The bar's fill moves instead of changing size, and arrives before live data is next drawn.
2. Home asks only for the paths its dashboard shows. Data goes on asking for everything.
3. The data stream stops while the page is hidden.
4. The photo is blurred once, into a picture.
5. Fitted text is measured once for each text and width.
6. Only the tiles whose own values changed are drawn again.

With the first two, the 24 widgets should cost about 10% of a core where they cost 32 to 38, and a light Home 2 to 4% where it costs 10 to 12.

### Keeping it down

A limit on CPU time would fail at random, given the factor of two between identical runs. The counts hold still, so a browser test can hold them on a dashboard fed a fixed stream: layouts a second, how much of the time anything is moving, messages received against paths shown, React commits a second, and how many of ten statuses from a plugin hold the page up for 50 ms or more. `npm run perf` stays for the CPU figures, which are what someone feels.
