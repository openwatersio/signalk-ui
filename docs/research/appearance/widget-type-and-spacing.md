# Type, spacing and alignment inside a widget

How should a widget set its numbers and words, so that they are balanced and hold still while their values change?

- **Examined:** public recordings from boats, read second by second, for how values change. Our widgets were measured in the gallery, in a browser. Marine, car and aircraft displays were measured from pictures in manuals and from source code, and software from source code and guidelines. All on 2026-12-31.
- **Versions:** signalk-ui 0.3.1 and what was on its `main` branch that day. Each source links to the version read.
- **Informs:** [layout in the widget spec](../../specs/widgets.md#layout-belongs-to-the-host) and [the design guidelines](../../design/README.md)

**Inference** marks what follows from the sources and isn't stated in them.

## Summary

- **A widget is judged while its numbers change.** In a battery recording the current changed width 6.5 times a minute and sign 4.8 times. Volts, coolant and oil pressure never changed width.
- **Left and centered numbers slide each time the width changes.** Over 5.4 minutes a battery's numbers slid 74 times with either one, and none with their digits ending at a fixed line. With room kept for a minute for the longest a number has been, they slid 7 times. Those numbers are its current and its power.
- **The problems at rest have two causes.** Each part of a widget is centered in a share of the tile, and each number is as large as its own share allows. Nothing sizes or places one part by another.
- **Instruments give the lead about twice the height of the rest:** mostly 1.6 to 2.2 times, where one number clearly leads. Labels sit 0.1 to 0.4 of a digit's height from their number.
- **No layout that fills a tile with the largest numbers that fit stays consistent.** [What follows](#what-follows) has the rules that do.

## How the values change

Read once a second from sample files in [canboat](https://github.com/canboat/canboat/tree/9b9a9ae135649e9e75f165968d7df2cbd6689d84/samples) and [Signal K's server](https://github.com/SignalK/signalk-server/tree/054b5fe443444d59dcb6e1bc8c019a5120eccc24/samples). Each row is one recording of up to 5.4 minutes from one boat. The count is how often a number's digits moved sideways in a minute, without counting a change of the digits themselves. The last two columns center the room that a number keeps for a minute: for one more digit than it has now, or for the longest it has been.

| Value | Range | Left | Centered | Right | Room for one more digit | Room for the longest |
| --- | --- | --- | --- | --- | --- | --- |
| Battery current | -15.3 to 23.8 A | 6.4 | 6.4 | 0 | 0.6 | 0.6 |
| Battery power, volts times current | -413 to 643 W | 7.2 | 7.2 | 0 | 3.5 | 0.7 |
| True wind speed | 2.0 to 15.1 kn | 7.0 | 7.0 | 0 | 0.2 | 0.2 |
| Heel, as a signed number | Both sides of zero | 11.7 | 11.7 | 0 | 0.6 | 0.6 |
| Engine speed | 786 to 3176 rpm | 2.2 | 2.2 | 0 | 0 | 0 |
| Battery volts | 27.0 V throughout | 0 | 0 | 0 | 0 | 0 |
| Coolant | 76 to 83 °C | 0 | 0 | 0 | 0 | 0 |
| Oil pressure | 1.9 to 4.5 bar | 0 | 0 | 0 | 0 | 0 |

- **There are two kinds of value.** Current, power, wind and heel pass zero or ten all the time. Volts, temperatures and pressures keep their width, and any alignment holds them still.
- **Left moves the most.** A minus sign or a digit is added at the left, so every digit after it moves a whole digit's width. Centered moves half as far, as often.
- **Room matters more than alignment alone.** Power goes from one digit to three, so room for one more digit isn't enough and it still slides 3.5 times a minute. Room for the longest stops nearly all of that, and leaves a short number further to the side.
- **Fast changes can't be read.** [MIL-STD-1472H](https://cvgstrategy.com/wp-content/uploads/2023/04/MIL-STD-1472G.pdf) (edition H, though the file is named G), 5.17.22.1.1.1: "Values that the user must reliably read shall not be updated more often than once per second." [NUREG-0700](https://www.osti.gov/servlets/purl/1644018), 1.3.5-6, says the same of digits that change rapidly. How often our widgets update wasn't measured.

![The battery and wind speed at three moments, aligned four ways](widget-type-and-spacing/in-motion.png)

### Our own numbers change shape

Two things in [units.ts](../../../src/data/units.ts) add to the movement:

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

### What products do when a number changes

| Product | Where the number is | What moves when it gains a digit or a sign |
| --- | --- | --- |
| [OpenBridge](https://github.com/Ocean-Industries-Concept-Lab/openbridge-webcomponents/blob/9a1eef0a3c8528d8b8205e940e1ba6df2cdc23e9/packages/openbridge-webcomponents/src/building-blocks/readout-block/readout-block.ts) | Against the right, with room for a set number of digits and a place for the sign | Nothing, when both are set |
| [Victron](https://github.com/victronenergy/gui-v2/blob/567ce00beeb0ad5f7c7d88b6f5f880b7e7697edf/components/QuantityLabel.qml#L31-L46) | Centered together with its unit | The number and its unit |
| [Victron's battery](https://github.com/victronenergy/gui-v2/blob/567ce00beeb0ad5f7c7d88b6f5f880b7e7697edf/components/widgets/BatteryWidget.qml#L299-L332) | Volts at the left edge, amps centered, watts at the right edge | The side that is away from the edge. The type gets smaller when the three don't fit |
| [KIP](https://github.com/SK-Addons/Kip/blob/2a9f586f9b273061d0e1b760812c995c7e93e4d8/src/app/widgets/widget-numeric/widget-numeric.component.ts#L332-L347) | Centered, with the unit at the bottom right | The number, and [its size](https://github.com/SK-Addons/Kip/blob/2a9f586f9b273061d0e1b760812c995c7e93e4d8/src/app/core/services/canvas.service.ts#L465), which is fitted to each new text |

Victron keeps a value from [flickering between W and kW](https://github.com/victronenergy/gui-v2/blob/567ce00beeb0ad5f7c7d88b6f5f880b7e7697edf/src/units.cpp#L315-L326): it changes to the larger unit at 10,000, and back at 9,000.

### How often a number should change

- **To be read:** at most once a second, as above. **To see which way it is going:** "three to four times per second" (MIL-STD-1472H, 5.17.22.1.1.2).
- **Movement has to match the trend.** When digits change or scroll there should be no "confusing motion effects such that the apparent motion does not match the actual trend" ([FAA AC 25-11B](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_25-11B.pdf), 5.7.2.1). It also leaves out leading zeros, which rules them out as a way to keep a number's room.
- **A glance needs more than digits.** Digits alone "should not be used in place of analog formats" for an engine value that a pilot watches "with a quick glance" ([FAA AC 23.1311-1C](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_23_1311-1C.pdf), 9.4).
- **Instruments let the owner smooth a value.** B&G's [H5000](https://productimageserver.com/literature/ownersManual/84018OM.pdf) has a damping of 0 to 9 seconds for each of heading, wind, speed, course, heel, trim and tide. It can also relax by itself while a value changes fast. Damping is apart from how often the display updates.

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
- **A rudder's arc leaves half its tile empty,** and a switch stays one size in a tile of any size. Neither was looked at further.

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
| [Victron GUI](https://github.com/victronenergy/gui-v2/blob/567ce00beeb0ad5f7c7d88b6f5f880b7e7697edf/themes/typography/SevenInch.json), source | 2.0 to 4.6 | Above | Not measured | A unit shares its value's baseline |
| [OpenBridge](https://github.com/Ocean-Industries-Concept-Lab/openbridge-webcomponents/tree/9a1eef0a3c8528d8b8205e940e1ba6df2cdc23e9), source | 2.0, and 1.5 when small | Below, or beside | At least 0.33 | Shared baseline |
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

`text-box: trim-both cap alphabetic` removes it. It works in [Chrome 133, Safari 18.2 and Firefox 154](https://github.com/mdn/browser-compat-data/blob/a8477a5e43a6698bdf91fae979d3b23c7a0631ab/css/properties/text-box-trim.json) and later, and not in Firefox's long-term release, 153. A line height of 0.711 does nearly the same in every browser, and leaves the digits 0.014 of their size high: 1 px at 96. **Inference:** the line height is the better choice here, since boats have old browsers.

## What follows

Sizing each number to fill the room it has is what makes the layouts differ. A longer value, a word or a bar changes the room, so two widgets in the same tile end up with other sizes, and with their readings arranged another way. These rules come from drawing all the built-in widgets at every size a tile has, and comparing them side by side:

- **The tile decides, and not the widget.** One size for the main number, one place for the other readings and how many of them there are follow from a tile's width and height. Two widgets in tiles of one shape then match.
- **Everything else is a share of the main number.** The others are about a third of its size, and labels and units a quarter. With two in a wide tile, a third lets their two lines fill the main number's height.
- **Stacked, the other readings are a row, and in a wide tile they are a stack.** One rule for every widget matters more than which of the two it is. Mixing them by widget is what looks wrong beside each other.
- **Digits end on one line and units start on one** in a stack. In a row each reading keeps its own center, so one that gains a digit moves no other.
- **A label is there when the unit doesn't say what a value is,** and then on every reading of the widget.

The [widget spec](../../specs/widgets.md#layout-belongs-to-the-host) has the layouts and the sizes.

### Alternatives

- **Against the right edge of each column.** Nothing ever slides. A short number sits against one side of the tile whether it changes or not, so a steady temperature is never centered.
- **Room for the most a value can ever be.** It never slides either. Few values have a known range, and a current of 2 A would sit three digits from center.
- **Keeping room for longer.** Two minutes in place of one takes the battery current from 0.6 slides a minute to 0.2, and leaves a number off center for twice as long after a change.
- **More space around the main number on purpose,** as on B&G's Nemesis, where the name and unit are in opposite corners. It suits a tile with one value.

## What could not be checked

- **Which layout is read faster.** No study was found on the size of the main number to the rest, or on how far a label may be.
- **A lead with four readings** is in none of the software measured, so the size of the others beside it is an inference.
- **Manual pictures may be redrawn and not photographed.** The pictures of the i70s seem to be. Audi's cluster was measured in a photo taken at an angle.
- **Maretron's** site refused the request. Its manual says a value is centered with its title on top and its units at the lower right.
- **Not looked at:** B&G Zeus's data bar, Garmin G3X, Boeing's engine page and Tesla.
- **ISO 15008,** on text in cars, wasn't read.
- **On a boat.** The layouts were compared on a desk, and not on a boat's tablet, at a distance or at night.
- **Each value comes from one or two boats,** in recordings of minutes. A day's sailing may change more or less.
- **Whether half a digit off center bothers anyone** on a number alone in its tile. No source was found on it.
