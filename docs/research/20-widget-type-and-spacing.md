# Type, spacing and alignment inside a widget

Research and a proposal for how a widget sets its numbers and words: how much space is around the main number, what lines up across a row, how large the other values are beside it, and how near a label is to its value. It covers the built-in widgets in [widgets.md](../specs/widgets.md). Which fields a widget shows, and at which size, stays as it is.

Researched 2026-12-31. How values change was measured in public recordings from boats, and the proposed layouts were drawn from those recordings second by second. The widgets were measured in the gallery, in a browser. Marine, car and aircraft displays were measured from pictures in manuals and from source code, and software from source code and guidelines. **Inference** marks what follows from those and isn't stated in them. The pictures of proposed layouts are drawings to scale and not the running widgets. [What could not be checked](#what-could-not-be-checked) is at the end.

## Summary

- **A widget is judged while its numbers change.** In a battery recording the current changed width 6.5 times a minute and sign 4.8 times. Volts, coolant and oil pressure never changed width.
- **Left and centered numbers slide each time the width changes.** Over 5.4 minutes a battery's numbers slid 74 times with either one, none with their digits ending at a fixed right edge, and 6 with the proposal.
- **Proposal: digits end on one line, in a centered place.** Each number has room for as many digits as it has lately needed. Its digits end at the right of that room and its unit follows, and the room and unit together are centered. A steady number is exactly centered, and a changing one keeps its digits still.
- **The minus sign hangs outside,** so going from charging to discharging moves nothing.
- **Four problems at rest have two causes.** Each part of a widget is centered in a share of the tile, and each number is as large as its own share allows. Nothing sizes or places one part by another.
- **Instruments give the lead about twice the height of the rest:** mostly 1.6 to 2.2 times, where one number clearly leads. Labels sit 0.1 to 0.4 of a digit's height from their number.
- **Sizes:** one gap throughout a widget, numbers in a row on one baseline, other values at half the lead, and a value's word right under it.

## How the values change

Read once a second from sample files in [canboat](https://github.com/canboat/canboat/tree/master/samples) and [Signal K's server](https://github.com/SignalK/signalk-server/tree/master/samples). Each row is one recording of up to 5.4 minutes from one boat. The count is how often a number's digits moved sideways in a minute, without counting a change of the digits themselves.

| Value | Range | Left | Centered | Right | Proposed |
| --- | --- | --- | --- | --- | --- |
| Battery current | -15.3 to 23.8 A | 6.4 | 6.4 | 0 | 0.6 |
| Battery power, volts times current | -413 to 643 W | 7.2 | 7.2 | 0 | 3.5 |
| True wind speed | 2.0 to 15.1 kn | 7.0 | 7.0 | 0 | 0.2 |
| Heel, as a signed number | Both sides of zero | 11.7 | 11.7 | 0 | 0.6 |
| Engine speed | 786 to 3176 rpm | 2.2 | 2.2 | 0 | 0 |
| Battery volts | 27.0 V throughout | 0 | 0 | 0 | 0 |
| Coolant | 76 to 83 °C | 0 | 0 | 0 | 0 |
| Oil pressure | 1.9 to 4.5 bar | 0 | 0 | 0 | 0 |

- **There are two kinds of value.** Current, power, wind and heel pass zero or ten all the time. Volts, temperatures and pressures keep their width, and any alignment holds them still.
- **Left moves the most.** A minus sign or a digit is added at the left, so every digit after it moves a whole digit's width. Centered moves half as far, as often.
- **Room matters more than alignment alone.** Power is the proposal's worst case, because it goes from one digit to three and room is kept for only one more digit than is showing. Two would hold it stiller, and push a short number further to the side.
- **Fast changes can't be read.** [MIL-STD-1472H](https://cvgstrategy.com/wp-content/uploads/2023/04/MIL-STD-1472G.pdf), 5.17.22.1.1.1: "Values that the user must reliably read shall not be updated more often than once per second." [NUREG-0700](https://www.osti.gov/servlets/purl/1644018), 1.3.5-6, says the same of digits that change rapidly. How often a widget updates is not part of this proposal.

![The battery and wind speed at three moments, aligned four ways](widget-type/in-motion.png)

### Our own numbers change shape

Two things in [units.ts](../../src/data/units.ts) add to the movement:

- **Decimals come and go.** A value with no display format has two decimals under 10, one under 100 and none above. Passing 10 changes them.
- **Zero can be negative.** A small negative value reads "-0.0", so a battery at rest flickers between that and "0.0".

### What typography says

| Source | On aligning numbers |
| --- | --- |
| [Bringhurst](http://seas.elte.hu/w/!typography/_media/bringhurst.pdf), 4.4.3 | "Set lists and columns of figures to align flush right or on the decimal." |
| [Few](https://fenix.iseg.ulisboa.pt/downloadFile/1407508027555973/Few_2012_Chpt-8.pdf), chapter 8 | "Aligning numbers to the left or center makes them difficult to compare." |
| [Felici](https://creativepro.com/the-path-to-beautiful-tables-part-iii-working-with-numbers/) | Different kinds of value "should not decimal align", and centering "probably works best" |
| [NUREG-0700](https://www.osti.gov/servlets/purl/1644018), 1.3.5-4 | "Numeric displays should accommodate the parameter's full range." |
| [Microsoft](https://learn.microsoft.com/en-us/typography/develop/character-design-standards/math) | A minus sign is as wide as a digit |

The books align numbers so that a column can be compared. A battery's volts and watts aren't compared. **Inference:** in a widget the reason for a fixed right edge is that digits stay where the eye left them, and the reason to center is balance. The two can be had together, by centering the room and not the number.

Products differ. [OpenBridge](https://github.com/Ocean-Industries-Concept-Lab/openbridge-webcomponents) aligns right, keeps room for a set number of digits, and keeps a place for the sign so that the width doesn't change across zero. [Victron](https://github.com/victronenergy/gui-v2) centers the number with its unit and keeps no room, so its numbers slide.

## What is wrong now

Measured from the top of the digits to the line they stand on, so the blank space a line of text brings with it counts as space. The sizes are the gallery's: a tablet's tiles, a phone's, and a tablet's at twice and four times the size.

### Space around the main number

The number is centered in what the other parts leave, so its gaps differ from every other gap.

| Widget | Gap over the number | Gap under it | The other gaps |
| --- | --- | --- | --- |
| Battery, `2x2` tablet | 33 | 33 | 15 and 24 |
| Battery, `2x2` twice the size | 66 | 70 | 27 and 47 |
| Tank, `2x1` twice the size | 44 | 46 | 10 |
| Level, `1x1` twice the size | 65 | 67 | Only these |
| Number, `2x1` four times the size | 65 | 85, to its own unit | 52 under the unit |

A number with no unit, such as a wind angle, sits high in its tile, because the line for the unit is kept when it is empty.

### Lines that nearly meet

| Widget | What misses | By |
| --- | --- | --- |
| Battery, `2x1` | 82% and 12.8 V | 16 px on a tablet, 55 at twice the size |
| Battery, `2x1` | -4.2 A and the bottom of the bar | 9 px on a tablet, 11 on a phone |
| Engine, `2x1` | "rpm" and 4.1 bar | 11 px on a tablet, 41 at twice the size |
| Solar charger, `2x1` | 186 and 13.2 A | 22 px on a tablet, 44 at twice the size |
| Solar charger, `2x1` | The unit W and the "Battery" row | 4 px on a tablet, 8 at twice the size |

### Other values that outweigh the main one

Their size as a share of the main number's.

| Widget | Tablet | Phone | Twice the size | Four times |
| --- | --- | --- | --- | --- |
| Engine, `2x1` | 1.11 | 1.79 | 1.73 | 1.99 |
| Solar charger, `1x1` | 0.68 | 1.03 | 0.81 | Not drawn |
| Battery, `1x1` | 0.67 | 0.79 | 0.67 | Not drawn |
| Battery, `2x1` | 0.61 | 0.57 | 0.60 | 0.61 |
| Engine, `2x2` | 0.55 | 0.55 | 0.55 | Not drawn |
| Battery, `2x2` | 0.33 | 0.35 | 0.33 | Not drawn |

The number in a dial is held to 46% of the dial's width, while the numbers beside the dial fill their half of the tile.

### Labels far from their values

The space between a word and its number, in heights of that number's digits.

| Widget | Tablet | Phone | Twice the size |
| --- | --- | --- | --- |
| Engine, `2x2`, "Oil" | 13.1 | 8.0 | 12.5 |
| Solar charger, `2x2`, "Panel" | 8.3 | 4.4 | 8.1 |
| Engine, `2x1`, "Oil" | 4.2 | Under it | 2.3 |

On a phone the words go under the numbers in a wide engine. There the gap between "Coolant °C" and the next value is about the same as the gap to its own, so it reads as one list of four lines.

### Others of the same family

- **Three alignments in one tile.** A battery at `2x2` has its name on the left, its charge in the center, and its readings against both edges. A solar charger's readings are on the right.
- **The unit moves.** The solar charger's W is under its number at `2x1` and `2x2` and after it at `1x1`, while every other unit in the tile is after its number.
- **A bar and a tank's line of words stay small.** The bar is 12 px thick and "124 L of 200 L" is 12 px high beside a number of 274.
- **A rudder's arc leaves half its tile empty,** and a switch stays one size in a tile of any size. Neither is part of this proposal.

## What instruments do

Ratios compare the height of digits, except Victron's, which are font sizes. A gap is between a label and its digits, as a share of the digits' height. "Measured" is from a picture, to about 1 px.

| Display | Lead to the rest | Label | Gap | Across a row |
| --- | --- | --- | --- | --- |
| [B&G Nemesis](https://media1.svb-media.de/media/snr/525417/pdf/shortmanual_2024-11-27_11-12-19_bcab23f1417dfe507e5178be2465cc2e.pdf), measured | 2.2 | Name top left, unit bottom right | 0.9 | Each centered in its own tile |
| [B&G H5000](https://productimageserver.com/literature/ownersManual/84018OM.pdf), measured | 1.6 | Above | 0.08 to 0.14 | Tops align in one row, baselines in the other, with dividers |
| [B&G Triton2](https://busse-yachtshop.de/pdf/bg-Triton2-operator-manual.pdf), measured | 1.7 | Above | 0.09 to 0.16 | Equal cells with dividers |
| [Garmin GNX 20](https://static.garmin.com/pumac/GNX_20_21_OM_EN.pdf), measured | 3.2 | Below the small ones | 0.10 | The small ones share a baseline |
| [Garmin GPSMAP, Mercury page](https://www8.garmin.com/manuals/webhelp/gpsmap8400-8600/EN-US/GUID-64E4F5B6-0525-48F1-B6F0-E46364A7D343.html), measured | 2.1 | Unit below | 0.21 to 0.44 | Speed and both rpm share a baseline |
| [Raymarine Axiom, race timer](https://backend.seatronic.no/media/productattach/l/i/lighthouse_4__v4.10.149__advanced_operation_instructions_81406__rev_26___en____compressed_5.pdf), measured | 2.2, then 2 again | Above | 0.15 to 0.3 | Different sizes don't share one |
| [Mercury VesselView](https://www.boat-fuel-economy.com/vesselview-502-702-703-903-manual.pdf), measured | 1.8 | Above, unit below | 0.33 | Both rpm share a baseline |
| [Victron GUI](https://github.com/victronenergy/gui-v2/blob/main/themes/typography/SevenInch.json), source | 2.0 to 4.6 | Above | Not measured | A unit shares its value's baseline |
| [OpenBridge](https://github.com/Ocean-Industries-Concept-Lab/openbridge-webcomponents), source | 2.0, and 1.5 when small | Below, or beside | At least 0.33 | Shared baseline |
| [Garmin G1000 NXi](https://static.garmin.com/pumac/190-02177-02_a.pdf), measured | 1.5 | Above a gauge, beside a number | 0.36 | A label and its number share a baseline |
| [Audi's cluster](https://www.autoweek.com/news/technology/a1691036/should-you-get-virtual-cockpit-your-next-audi-or-volkswagen/), measured in a photo | 2.0 | Unit below | 0.38 | The rest share a baseline |

**Some do what our engine does.** The number in a dial is 0.4 of the ones beside it on a [Raymarine i70s](https://docs.raymarine.com/81401/en-US/latest/81401%20(Rev%206)%20(en-US).pdf) and 0.6 on Axiom's engine page. Those dials have needles, scales and most of the screen. Ours are plain arcs that take less than half the tile, so the number has to lead.

**Three published rules apply:**

- [MIL-STD-1472H](https://cvgstrategy.com/wp-content/uploads/2023/04/MIL-STD-1472G.pdf), 5.17.28, on telling things apart by size: "No more than three size levels shall be used. The major dimensions of the larger size shall be not less than 150 percent of the major dimension of the smaller."
- The same, 5.4.2.4: "Labels shall be placed on or very near the items that they identify."
- [FAA AC 25-11B](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_25-11B.pdf), 5.5.4.1, asks that "the spatial relationships between labels and the objects they reference are clear."

No standard was found that says which lines numbers of different sizes should share. **Inference:** makers either share a baseline or put a line or a tile's edge between the two. We have no lines inside a tile, so a shared baseline is what is left.

## What software does

| System | The rest, to the lead | Label | Alignment |
| --- | --- | --- | --- |
| [Grafana stat](https://github.com/grafana/grafana/blob/2cf42da84bb74c3831c0b04378cc24f66805f07c/packages/grafana-ui/src/components/BigValue/BigValueLayout.tsx#L519-L577) | 0.4 for the change | Above, no gap | Name and value centered as one group |
| [Grafana stat, wide](https://github.com/grafana/grafana/blob/2cf42da84bb74c3831c0b04378cc24f66805f07c/packages/grafana-ui/src/components/BigValue/BigValueLayout.tsx#L338-L398) | 0.4 for the change | At the far side from its value | Centers |
| [Home Assistant entity card](https://github.com/home-assistant/frontend/blob/3654c03875fa3f271f743f10d14d372995eb8d51/src/panels/lovelace/cards/hui-entity-card.ts#L388-L467) | 0.57 for the unit | Above | Number and unit on a baseline, 4 px apart |
| [Wear OS data card](https://github.com/androidx/androidx/blob/1569b77e38baf71ec21f2014df48b0c333b2a978/wear/protolayout/protolayout-material3/src/main/java/androidx/wear/protolayout/material3/DataCardDefaults.kt#L209-L247) | 0.33 to 0.58 | Below, no gap | A column |
| [Carbon Charts gauge](https://github.com/carbon-design-system/carbon-charts/blob/549bdc8316cc39a3997f42ae66b9621e318ca104/packages/core/src/configuration.ts#L662-L680) | 0.31 for the change | Below | Centered |
| [Tremor KPI card](https://github.com/tremorlabs/tremor-blocks/blob/b319e8d3d3678a4f60f4802f7e85bc1abc52d598/src/content/components/kpi-cards/kpi-card-01.tsx#L36-L44) | 0.47 | Above, 8 px | Baseline |

- **They group first, then place the group.** Neither Grafana nor Home Assistant centers a number alone in the space left over.
- **Nearness is what ties a label to a value.** "Elements separated by whitespace are perceived as being less related" ([Nielsen Norman Group](https://www.nngroup.com/articles/gestalt-proximity/)). [GOV.UK's summary list](https://github.com/alphagov/govuk-frontend/blob/62070ee7343e6b35f3cca7d8bc3524a12fa6219a/packages/govuk-frontend/src/govuk/components/summary-list/_mixin.scss) starts a value right after its label's column and never at the far edge.
- **Apple and Google align to baselines.** Apple says that aligning text "to its baseline rather than to the bottom of its frame produces the best layout effect in many cases" ([VerticalAlignment](https://developer.apple.com/documentation/swiftui/verticalalignment)). Apple publishes no size ratio for a widget's text.

### The blank space around digits

Roboto Flex's digits are 0.711 of the font size high. At a line height of 1 there is 0.131 of the size blank above them and 0.158 below, which is 13 and 15 px for a 96 px number.

`text-box: trim-both cap alphabetic` removes it. It works in [Chrome 133, Safari 18.2 and Firefox 154](https://github.com/mdn/browser-compat-data/blob/main/css/properties/text-box-trim.json) and later, and not in Firefox's long-term release, 153. A line height of 0.711 does nearly the same in every browser, and leaves the digits 0.014 of their size high: 1 px at 96. **Inference:** the line height is the better choice here, since boats have old browsers.

## Proposal

### Rules

General ones, for [the design guidelines](../design/README.md):

- **Judge a number while it changes.** Try every layout with values that pass zero, gain a digit and go missing, before it is called right. A picture of one moment isn't enough.
- **Digits stay where they are.** A number that gains a digit or a sign doesn't move the ones already there. Its digits end at a fixed line, its unit starts right after, and the minus sign hangs outside. Repeated numbers are never aligned left.
- **What is centered is the room, not the number.** The room fits the longest the number has been in the last minute, up to one digit more than it has now. A steady number fills it and is centered. In a column of numbers the digits end on one line and the units start on one.
- **A value keeps its decimals.** They don't change as it passes 10 or 100, and nothing reads as negative zero.
- **What leads is plainly larger.** Beside one main number, every other is about half its height and never more than two thirds. Where the main one has little room, the others get smaller with it.
- **One gap runs through a thing.** Everything in a tile that is stacked has the same space between every two parts, measured from the digits and not from the box around them. Room left over is shared by all the gaps, and never collects around one part.
- **Numbers side by side stand on one line,** whatever their sizes. Two beside a larger one fill its height: the top of the first meets its top, and the second stands on its line.
- **A label touches its value.** It is centered right under it, no further than half the height of the digits, and nearer than anything else is. A wider place gets more columns, and never a wider gap between a word and its number.

Existing rules change to match. "What it is goes on the left, what to do about it on the right" is for rows of settings, and has to say that it isn't for readings. "The same value keeps its size as it changes" gains its place. "Words on one line stand on one line" gains the numbers beside each other.

### Layouts

| Widget | Layout |
| --- | --- |
| A main number or level with readings that have no words, `2x1` | The two readings beside the main number, filling its height, at 0.4 of its size, with equal space left, between and right. A bar runs the full width under both |
| The same with words, `2x1` | The main number centered, with the readings in a row under it |
| `2x2` | The main number centered, its bar, and the readings in centered columns: three or four across where they fit at 14 px, and two otherwise |
| A dial, `2x2` | The dial as large as the readings leave, with the readings in columns under it |
| A dial, `2x1` | The dial takes the tile's height. The readings are beside it in columns on its number's line, with their words on its unit's line. Where two don't fit across, they are under each other |
| `1x1` | The main number over one more, at 0.6 of its size |
| `1x2` with an upright level | A larger number and the line of words close under the level |
| Numbers that matter alike | Side by side, each centered in its half. In a `1x1`, over each other with their digits ending on one line |
| One number | Centered in the tile, with its unit after it |

The number in a dial can take 60% of the dial's width in place of 46%. Only a dial's unit is under its number. A bar and a line of words under a number grow with a large tile.

### What it changes

Sizes in px, main number then the others.

| Widget | Tablet now | Tablet proposed | Phone now | Phone proposed | Twice the size now | Twice proposed |
| --- | --- | --- | --- | --- | --- | --- |
| Battery, `2x1` | 40, 24 | 64, 25 | 34, 20 | 45, 18 | 103, 62 | 134, 54 |
| Battery, `2x2` | 70, 23 | 89, 28 | 60, 21 | 64, 20 | 174, 58 | 187, 60 |
| Battery, `1x1` | 29, 19 | 45, 27 | 24, 19 | 30, 18 | 79, 53 | 86, 51 |
| Engine, `2x1` | 17, 19 | 25, 14 | 12, 22 | 23, 14 | 36, 62 | 61, 31 |
| Engine, `2x2` | 28, 16 | 51, 16 | 28, 16 | 41, 14 | 67, 37 | 117, 38 |
| Solar charger, `2x1` | 46, 15 | 40, 20 | 32, 22 | 40, 20 | 98, 58 | 104, 52 |
| Solar charger, `2x2` | 56, 21 | 65, 19 | 56, 21 | 47, 17 | 133, 50 | 136, 42 |
| Alternator, `2x1` | 41 | 37 | 29 | 26 | 85 | 77 |
| Alternator, `1x1` | 24 | 38 | 21 | 25 | 66 | 85 |
| Number, `2x1` | 48 | 69 | 48 | 50 | 122 | 146 |
| Number, `1x1` | 41 | 37 | 28 | 23 | 91 | 83 |

The proposed sizes are for the recorded values, and those now are for the gallery's. A solar charger's number is made up and has four digits where the gallery's has three.

**What it costs:**

- **A number that has lately been longer sits to the right of center,** by half a digit at most. The wind speed did for 89% of its recording, because a gust over 10 knots came nearly every minute. It shows most in a tile with one number.
- **Room for a digit and a sign makes some numbers smaller.** A number alone in a `1x1` goes from 41 to 37 px on a tablet and from 28 to 23 on a phone. A phone's square solar charger goes from 56 to 47.
- **A wide engine's coolant and oil** go from 19 to 14 px on a tablet and from 22 to 14 on a phone, so that the rpm leads.

### Pictures

Each has the tablet's tiles, the phone's, and the tablet's at twice the size. Volts, current, wind and engine values are recorded. Watts are volts times current. Charge, temperature, tank and solar values are made up.

![Battery, before and proposed at two moments](widget-type/battery.png)

![Engine, before and proposed at two moments](widget-type/engine.png)

![Engine with four readings, before and proposed at two moments](widget-type/engine-all.png)

![Solar charger, before and proposed at two moments](widget-type/solar-charger.png)

![Tank, before and proposed](widget-type/tank.png)

![Level, before and proposed](widget-type/bar.png)

![A number, before and proposed at two moments](widget-type/number.png)

![Alternator, before and proposed at two moments](widget-type/alternator.png)

![Gauge, before and proposed at two moments](widget-type/gauge.png)

![Long, short and missing values](widget-type/extremes.png)

### Alternatives

- **Right, against the edge of each column.** Nothing ever slides. A short number sits against one side of the tile whether it changes or not, so a steady temperature is never centered.
- **Centered, for steady values only.** Volts and temperatures would be centered and current and power aligned right. The proposal gives the same result without a list of which is which, and a value that starts to change is already held.
- **Room for the most a value can ever be.** It never slides either. Few values have a known range, and a current of 2 A would sit three digits from center.
- **Keeping room for longer.** Two minutes in place of one takes the battery current from 0.6 slides a minute to 0.2, and leaves a number off center for twice as long after a change.
- **The word above its value.** It is the most common place on marine displays. Under is chosen because a dial's unit is under its number, and it is where words already go on a phone. A reading without a word, such as a battery's current, also lines up with its neighbors without a blank line over it.
- **Rows with the word right beside the number.** It fixes the distance, and still costs the dial a row for each value.
- **More space around the main number on purpose,** as on B&G's Nemesis, where the name and unit are in opposite corners. It suits a tile with one value. With readings under it the number would be smaller than it has to be.

### The apps

iOS and Android draw the same widgets with fit rules of their own, so each needs its own change to follow, with the same minute of room kept. On iOS a font's `capHeight` gives the height of its digits, and on Android `FirstBaseline` gives the line they stand on.

## What could not be checked

- **Which layout is read faster.** No study was found on the size of the main number to the rest, or on how far a label may be.
- **A lead with four readings** is in none of the software measured, so half the lead's size is an inference for it.
- **Manual pictures may be redrawn.** The i70s's look it. Audi's cluster was measured in a photo taken at an angle.
- **Maretron's** site refused the request. Its manual says a value is centered with its title on top and its units at the lower right.
- **Not looked at:** B&G Zeus's data bar, Garmin G3X, Boeing's engine page and Tesla.
- **ISO 15008,** on text in cars, wasn't read.
- **The proposed layouts are drawings.** They haven't run in the app, or been seen on a boat's tablet, at a distance or at night. Alarms were not drawn.
- **Each value comes from one or two boats,** in recordings of minutes. A day's sailing may change more or less.
- **Whether half a digit off center bothers anyone** on a number alone in its tile. No source was found on it.
