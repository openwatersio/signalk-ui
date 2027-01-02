# Performance

This UI stays open all day: on a tablet at the helm, a laptop at the chart table, a Raspberry Pi behind a screen. What a page costs the processor is heat, fan noise and battery there. This is how the project keeps that cost down: what it holds to, how it measures, what the pages cost today, and what is known to cost more than it should.

## What we hold to

- **A page costs what it shows.** A page with nothing live on it costs close to nothing. A dashboard with one number costs less than one with twenty-four widgets.
- **Nothing moves unless a value changed, and what moves comes to rest.** Motion that follows live data ends before the data is next drawn, and it doesn't change the size of anything. The [design guidelines](design/README.md) have the rule.
- **Live data never holds up a tap.** Nothing the boat sends keeps the page's main thread busy for 50 ms or more in one piece.
- **Work is in proportion to what changed.** One plugin's new status changes that plugin's line. It doesn't rebuild a list of 800.
- **Measure before changing anything.** The cause is rarely the one that comes to mind first. Drawing live values with React, the usual suspect, takes under 1% of a core here.

## How we measure

```bash
npm run perf
```

[scripts/perf.mjs](../scripts/perf.mjs) builds the checkout, starts a Signal K server of its own, opens each page in a browser and prints what it cost. It lists the pages and its options. Name pages to measure only those, such as `npm run perf -- home-24-widgets data`.

### The boat

The server runs [a plugin that plays a busy boat](../scripts/perf/busy-boat/index.cjs): about 140 paths on the own vessel, each at the rate an NMEA 2000 network sends it (heading, position, wind and attitude ten times a second, engines four times, electrical once), and 60 other vessels. The server's sample NMEA 0183 data plays as well. A page that follows the whole boat receives about 400 stream messages a second.

The plugin also says how many readings it has sent, once a second, as plugins that forward or log data do. The server passes each status on to every open page. `--no-status` leaves that out. A test boat whose plugins stay silent hides what statuses cost.

The server has 13 plugins and its store lists about 800 packages. The page is signed in as an admin, who gets the list of plugins on every page, or with `--crew` as someone who can only read.

### What is measured

Each page is opened in a window of 1440 by 800 at twice the density, left for 10 seconds, and measured for 30. The UI is a production build.

- **CPU** is the processor time of every process the browser has (the page, graphics, network and the browser itself) as a percent of one core. It is what someone feels.
- **Counts**, in Chromium: how busy the page's main thread was, how many times a second it laid the page out and worked out styles, how many stream messages arrived, and each stretch of 50 ms or more in which it could not answer a tap.
- `--renders` adds React commits and which components rendered.
- `--browser webkit` measures in WebKit as Playwright ships it, which stands in for Safari.
- `--css` adds a style rule to the page, to turn something off and see what it was costing.

### How far to trust a figure

- **CPU varies by up to a factor of two between identical runs.** A Home with no widgets has measured 5.4 and 10.9 on the same build with the same work done. The likely reason is that macOS moves a window nobody is looking at between its faster and slower cores. Compare runs made one after the other, make several, and give the range.
- **The counts hold still.** The same page gives the same layouts a second in every run. A claim that something got cheaper rests on a count where there is one.
- Graphics work is counted only as the CPU time of the graphics process. What the graphics chip draws is not measured.
- The figures come from an Apple silicon desktop. A third of a core is little there, and it is heat and a short battery on a fanless or older laptop.

## What the pages cost

Percent of one core in Chromium, on `main` at 7f4a5da9 on 2027-01-01, signed in as an admin with a plugin saying how it is doing each second. One run each, made one after the other.

| Page | CPU | Main thread busy | Layouts a second | Messages a second |
| --- | --- | --- | --- | --- |
| Home as a new boat gets it: photo, starter widgets, apps | 7.6 | 2.3% | 2 | 60 |
| Home, 24 widgets, photo background | 23.8 | 4.2% | 18 | 191 |
| Home, 24 widgets, no background | 17.7 | 4.8% | 18 | 191 |
| Home, one Number widget | 5.2 | 1.5% | 2 | 37 |
| Home, no widgets | 4.3 | 1.1% | 2 | 37 |
| Home, three graphs and three numbers | 4.0 | 1.2% | 2 | 99 |
| Data | 11.2 | 2.8% | 2 | 427 |
| One value's page | 14.1 | 3.5% | 2 | 429 |
| Notifications | 2.4 | 0.5% | 0 | 2 |
| Settings | 2.5 | 0.6% | 0 | 2 |
| Plugins | 3.3 | 0.8% | 0 | 2 |
| Plugins, Add | 3.6 | 1.2% | 0 | 2 |
| Plugins, everything in the store | 8.2 | 5.0% | 0 | 2 |
| Stock admin UI, Data Browser | 27.6 | 15.1% | 3 | 451 |
| Stock admin UI, dashboard | 7.4 | 1.5% | 8 | 2 |

The 24 widgets are 8 numbers, 4 gauges, 4 batteries, 4 tanks, 2 engines and 2 levels. Ten of them have a bar, and something on that dashboard is moving 42% of the time. The list of everything in the store was held up for 50 ms a few times in the 30 seconds. No other page was.

In WebKit, Home with 24 widgets and the photo measured 16.8 on a build with both changes to Home in it. The other WebKit figures are of a Home that was sent every value: as a new boat gets it 14.5, with no widgets 6.4. Data measured 28.8 with the photo and 15.0 without, and Settings 0.7.

## What costs, and what doesn't

Each of these was measured. The figures are percent of one core in Chromium unless they say otherwise.

### Motion that never rests

Live data is drawn at most every 500 ms, and on a boat underway nearly every reading differs from the last. Anything that eases to a new value for as long as that is always on its way somewhere. If it eases a width or a height, the browser lays the page out and paints it for every frame.

A dashboard of 24 widgets, ten of them with a bar whose fill eased its size over 500 ms, cost 32 to 38 and laid the page out 76 times a second. With the easing off it cost 11 and laid out 18 times. Moving the fill instead of resizing it takes the layouts away, and that alone saves most of the cost in WebKit. Chromium still draws every frame while anything moves, so the fill also has to arrive early: over 200 ms it is at rest for most of each half second.

A bar's fill is as long as its track and is moved into it in 200 ms. A [browser test](../test/e2e/widgets.spec.ts) holds that it lays nothing out and rests before the next reading.

Dials and graphs take the same 200 ms. The dot of a dial that points is turned as a whole drawing of its own, which lays nothing out. A dial that fills and a graph's line have a new shape in every frame, which is laid out inside that drawing alone: 28 a second, which together take 0.5 ms. The page writes a graph's shapes straight to the drawing, in the one loop that [glide.ts](../src/lib/glide.ts) runs, so React draws nothing for them.

The frames are what costs, and everything that moves shares them. On a dashboard of eight widgets in Chromium without a window, with every value changing, nothing moving cost 9, bars alone 26 to 28, and bars, dials and a graph 26 to 28. Without a window the processor does the graphics chip's work, so these compare with each other and not with the table above. A dashboard of graphs and dials with no bar has frames to draw where it otherwise had none.

### Every value, every update

A page that subscribes to everything on the own vessel is sent one message for each value each time it is reported, whatever it shows. A Home with no widgets that is sent everything costs about 10, and 1.5 with the stream cut off. Applying the messages takes the page's JavaScript under 1% of a core. The rest is the browser receiving them and handing them to the page.

Home asks for the paths of the dashboard in view and the three values in the line under the boat's name. A page names what it shows with `useBoatData(context, paths)`, and [connection.ts](../src/server/connection.ts) asks the server for those alone. Data, a value's page and Sources show everything and ask for everything.

| Home | Messages a second, everything | Only its paths | CPU, everything | Only its paths |
| --- | --- | --- | --- | --- |
| As a new boat gets it | 364 | 50 | 12.1 | 7.1 |
| No widgets | 364 | 31 | 10.5 | 4.6 |
| One Number | 364 | 31 | 10.4 | 5.0 |
| Three graphs and three numbers | 364 | 67 | 12.3 | 7.6 |
| 24 widgets, no background | 364 | 172 | 17.4 | 17.2 |
| 24 widgets, photo background | 364 | 172 | 22.5 | 24.1 |
| 24 widgets, photo background, WebKit | 364 | 172 | 20.5 | 16.8 |

With many widgets on one dashboard little is saved in Chromium: drawing them is what costs there. The messages an empty Home still gets are speed and course for the line under the boat's name.

A [browser test](../test/e2e/cost.spec.ts) holds that Home is sent what the dashboard in view shows, each path asked for once, and nothing for a value it doesn't show.

Every reading is still sent as it comes. The server can send at most one for a path every half second, which took an empty Home to 3.4 and the 24 widgets in WebKit to 12.1, but each of its two ways to do that can lose a reading. [The notes on the platform](research/signal-k/platform-constraints.md) say how.

### Work repeated for every status

The server tells every page each time a plugin or a connection says how it is doing, and a plugin that reports a count does that every second. Making the list of every plugin again for each one, the store's 800 packages included, took 100 to 120 ms of the main thread in one piece on this machine, on every page an admin has open, and cost 10 to 13. On a Windows laptop in Chrome someone measured 350 to 440 ms each and 66% of a core on Data.

[`usePlugins`](../src/plugins/usePlugins.ts) makes the list once for everything on the page, and a status changes only the plugins that have one. Someone who isn't an admin has no list of plugins and pays nothing. A [browser test](../test/e2e/cost.spec.ts) sends a plugin's status ten times and allows two of them to hold the page up for 50 ms or more.

### A photo blurred again and again

Behind a page of words the background photo is blurred with a filter. Chromium blurs it once. WebKit blurs it again whenever the page above it is drawn, and Data is drawn twice a second: 28.8 with the photo, 15.0 with no background, 14.7 with the photo left sharp. Pages that don't follow the boat are not affected.

### Smaller costs

- **Glass over a page that moves.** The blur behind the menu and buttons is drawn again when what is under it changes. Over a dashboard at rest the photo adds 4 and the glass 1.6.
- **One sheet of glass costs Chromium less than many.** With no space between them, widgets share one sheet over a photo. 24 of them on it cost 12 to 13, and 20 to 22 with glass behind each. WebKit as Playwright ships it doesn't draw the blur in its pictures, and has 14 to 18 against 13 to 14.
- **A name fitted to its tile is measured on every draw.** One with several wordings is tried in the page until one fits, each time its text changes. A widget's numbers are not: where they go is worked out from the widths of the font's characters in [metrics.ts](../src/widgets/metrics.ts), which takes under 0.2 ms a widget. A page of 24 widgets is laid out about twice a second and has about 35 style passes.
- **One value draws all of Home again.** Every 500 ms the whole page renders: 3 commits and about 1,150 component renders a second with 24 widgets, closed menus and dialogs among them. It costs well under 1% of a core here. A slow tablet may tell another story, and none was measured.

### Not a cause

- **Timers and animation loops.** None runs on. The ones there are tick every second or slower, or end. Everything the page moves itself shares [one loop](../src/lib/glide.ts).
- **A graph at rest.** Three graphs and three numbers cost what a Home with no widgets and the same stream costs. A graph keeps at most a week of 30 second steps and an hour of 2.5 second steps for each line. One of five minutes is drawn again every 2.5 seconds when nothing changes, which shows in no figure: measured in turn, graphs of an hour cost 9.4 and 10.0 and graphs of five minutes 9.9 and 10.2. Those graphs were measured without the glide that each step ends in.
- **Growth.** Over five minutes each on 24 widgets, on Data and on the graphs, the memory in use, the number of elements and the number of listeners ended where they began.

## What costs more than it should

In the order of what each would save:

1. **The stream goes on while the page is hidden.** Nothing stops when a tab goes to the background, apart from the alarm sounds. Drawing stops in a hidden tab, so the cost should be near that of a Home with no widgets, but that is reasoning: the browsers would not report a page as hidden on a machine with no screen, and it wasn't measured.
2. **The photo is blurred by a filter** where a picture blurred once would do.
3. **Fitted text is measured on every draw** where once for each text and width would do.
4. **All of Home renders for one value** where only the tiles whose values changed need to.
5. **The pages that list the store do some work for each status.** Add costs about 3 with statuses and 2 without, and the list of everything in the store about 7 and 2. The whole list is now and then held up for 50 ms.
6. **Paths of a dashboard looked at earlier keep coming** until Home is left, because the server can't end one subscription alone.
7. **The iOS and Android apps ask for every value**, whatever the screen shows.

## What isn't known

Safari itself, Firefox, a phone, a tablet, a Raspberry Pi and a slow computer have not been measured, nor has a tab in the background.

## Keeping it down

- **A test holds a count, never CPU.** A limit on CPU time would fail at random, given the factor of two between identical runs. [test/e2e/cost.spec.ts](../test/e2e/cost.spec.ts) feeds a page a fixed stream and holds what doesn't vary: layouts a second, whether anything is still moving, what is sent against the paths shown, React commits a second, and how many of ten statuses hold the page up for 50 ms or more.
- **A change meant to make a page cheaper says what it measured.** Run `npm run perf` on the pages it touches before and after, one run after the other, and put both in the pull request with the count that moved.
- **This document changes with the code.** A change that moves a figure in [What the pages cost](#what-the-pages-cost) measures it again. One that deals with something under [What costs more than it should](#what-costs-more-than-it-should) moves it up to [What costs, and what doesn't](#what-costs-and-what-doesnt), with the figures and the test that holds it. A cost found along the way is added to the list.
