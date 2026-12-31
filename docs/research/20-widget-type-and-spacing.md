# Type, spacing and alignment inside a widget

Research and a proposal for how a widget sets its numbers and words: how much space is around the main number, what lines up across a row, how large the other values are beside it, and how near a label is to its value. It covers the built-in widgets in [widgets.md](../specs/widgets.md). Which fields a widget shows, and at which size, stays as it is.

Researched 2026-12-31. The widgets were measured in the gallery, in a browser. Marine, car and aircraft displays were measured from pictures in manuals and from source code, and software from source code and guidelines. **Inference** marks what follows from those and isn't stated in them. The pictures of proposed layouts are drawings to scale and not the running widgets. [What could not be checked](#what-could-not-be-checked) is at the end.

## Summary

- **Four problems have two causes.** Each part of a widget is centered in a share of the tile, and each number is as large as its own share allows. Nothing sizes or places one part by another.
- **The engine is the worst.** In a wide tile its coolant and oil numbers are up to twice as large as its rpm. In a square one the word "Oil" is 13 digit heights from its number.
- **Instruments give the lead about twice the height of the rest:** mostly 1.6 to 2.2 times, where one number clearly leads. Software is alike, at 0.31 to 0.58 of the lead.
- **Labels sit 0.1 to 0.4 of a digit's height from their number,** mostly above or below it.
- **Proposal:** one gap throughout a widget, numbers in a row on one baseline, other values at half the lead, and a value's word always right under it, with values side by side in columns. The lead gets larger in nearly every tile.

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

- **What leads is plainly larger.** Beside one main number, every other is about half its height and never more than two thirds. Where the main one has little room, the others get smaller with it. A tile has three sizes of text at most: the main number, the other numbers, and words.
- **One gap runs through a thing.** Everything in a tile that is stacked has the same space between every two parts, measured from the digits and not from the box around them. Room left over is shared by all the gaps, and never collects around one part.
- **Numbers side by side stand on one line,** whatever their sizes. Two beside a larger one fill its height: the top of the first meets its top, and the second stands on its line.
- **A label touches its value.** It is right under it, no further than half the height of the digits, and nearer than anything else is. A wider place gets more columns, and never a wider gap between a word and its number.
- **One edge.** With more than one thing in a tile, everything starts at the edge the name starts at. Only a thing alone, a dial and an upright bar are centered.

Existing rules change to match. "What it is goes on the left, what to do about it on the right" is for rows of settings, and has to say that it isn't for readings. "Words on one line stand on one line" covers a label beside its number, and gains the numbers beside each other.

### Layouts

| Widget | Layout |
| --- | --- |
| A main number or level with readings that have no words, `2x1` | The two readings beside the main number, filling its height, at 0.4 of its size. A bar runs the full width under both |
| The same with words, `2x1` | The main number, with the readings in a row under it |
| `2x2` | The main number, its bar, and the readings in columns of equal width: three across where they fit at 14 px, and two otherwise |
| A dial, `2x2` | The dial as large as the readings leave, with the readings in columns under it |
| A dial, `2x1` | The dial takes the tile's height. The readings are beside it in columns on its number's line, with their words on its unit's line. Where two don't fit across, they are under each other |
| `1x1` | The main number over one more, at 0.6 of its size |
| `1x2` with an upright level | The same as now, with a larger number and the line of words close under it |
| Numbers that matter alike, side by side | The same as now, with each unit nearer its number |
| One number | The same as now, with the unit nearer. With no unit the number is centered by itself |

The number in a dial can take 60% of the dial's width in place of 46%. A main number's unit is after it wherever anything else is in the tile. A bar and a line of words under a number grow with a large tile.

**A row of three values, each over its word,** is the arrangement for a square engine. It fits a tablet's `2x2` and larger. Stacking also takes less height than three rows, so the dial grows: the rpm goes from 28 to 50 px on a tablet.

### What it changes

Sizes in px, main number then the others.

| Widget | Tablet now | Tablet proposed | Phone now | Phone proposed | Twice the size now | Twice proposed |
| --- | --- | --- | --- | --- | --- | --- |
| Battery, `2x1` | 40, 24 | 58, 23 | 34, 20 | 40, 16 | 103, 62 | 122, 49 |
| Battery, `2x2` | 70, 23 | 95, 33 | 60, 21 | 69, 22 | 174, 58 | 199, 71 |
| Battery, `1x1` | 29, 19 | 41, 25 | 24, 19 | 28, 17 | 79, 53 | 91, 55 |
| Engine, `2x1` | 17, 19 | 25, 14 | 12, 22 | 23, 14 | 36, 62 | 61, 31 |
| Engine, `2x2` | 28, 16 | 50, 16 | 28, 16 | 36, 18 | 67, 37 | 114, 42 |
| Solar charger, `2x1` | 46, 15 | 39, 20 | 32, 22 | 39, 19 | 98, 58 | 103, 51 |
| Solar charger, `2x2` | 56, 21 | 76, 21 | 56, 21 | 55, 24 | 133, 50 | 160, 49 |

**What it costs:** a wide solar charger's main number goes from 46 to 39 px on a tablet, because its readings go under it. The small readings of a wide engine go from 19 to 14 px on a tablet and from 22 to 14 on a phone. A phone's square engine with three readings has two in one row and one in the next.

### Pictures

Each has the tablet's tiles, the phone's, and the tablet's at twice the size.

![Battery, before and after](widget-type/battery.png)

![Engine, before and after](widget-type/engine.png)

![Engine with four readings, before and after](widget-type/engine-all.png)

![Solar charger, before and after](widget-type/solar-charger.png)

![Tank, before and after](widget-type/tank.png)

![Level, before and after](widget-type/bar.png)

![Number, before and after](widget-type/number.png)

![Alternator, before and after. The charger is the same](widget-type/alternator.png)

![Gauge, before and after](widget-type/gauge.png)

### Alternatives

- **The word above its value.** It is the most common place on marine displays. Under is chosen because a dial's unit is under its number, and it is where words already go on a phone. A reading without a word, such as a battery's current, also lines up with its neighbors without a blank line over it.
- **Rows with the word right beside the number.** It fixes the distance, and still costs the dial a row for each value.
- **More space around the main number on purpose,** as on B&G's Nemesis, where the name and unit are in opposite corners. It suits a tile with one value. With readings under it the number would be smaller than it has to be.

### The apps

iOS and Android draw the same widgets with fit rules of their own, so each needs its own change to follow. On iOS a font's `capHeight` gives the height of its digits, and on Android `FirstBaseline` gives the line they stand on.

## What could not be checked

- **Which layout is read faster.** No study was found on the size of the main number to the rest, or on how far a label may be.
- **A lead with four readings** is in none of the software measured, so half the lead's size is an inference for it.
- **Manual pictures may be redrawn.** The i70s's look it. Audi's cluster was measured in a photo taken at an angle.
- **Maretron's** site refused the request. Its manual says a value is centered with its title on top and its units at the lower right.
- **Not looked at:** B&G Zeus's data bar, Garmin G3X, Boeing's engine page and Tesla.
- **ISO 15008,** on text in cars, wasn't read.
- **The proposed layouts** were drawn for the values in the gallery. Long numbers, alarms and missing values were not drawn.
