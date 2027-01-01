# Gauge ranges: what instruments show

Where does each default range come from, and which values have no honest one? A gauge uses the ranges in [src/data/metadata.json](../../../src/data/metadata.json) where Signal K has no `displayScale` for a value. Each is the scale of an instrument sold for that value, or the limit its makers or a rule give. A range stored in Signal K, or set on a widget, wins over it.

- **Examined:** makers' catalogs and manuals, class rules and IMO resolutions, on 2026-12-22 and 2026-12-24
- **Versions:** the catalog, manual or rule that each range links to
- **Informs:** [the widget spec](../../specs/widgets.md) and [src/data/metadata.json](../../../src/data/metadata.json)

## Summary

- **Signal K sets no ranges, on purpose.** The specification says "it is up to the owner or their installer to configure".
- **NMEA 2000's limits aren't gauge ranges.** They are what a field can hold, such as ±180° for heel and 0 to 16,383 rpm.
- **Some values have no honest default.** Battery voltage, speed and depth depend on the boat, so they have none.

## The defaults

| Value | Range | Where it comes from |
| --- | --- | --- |
| Canting keel, `design.keel.angle` | ±55° | The widest found: [Cariboni](https://www.cariboni-italy.com/media/1637169062.pdf) sells keel systems that cant 40°, 45° and 55° each way. [IMOCA's rule](https://www.imoca.org/mediacenter/uploads/imoca_cr_2028_v3-07.pdf) allows 38° and the [Volvo Open 70's](http://ranc.es/wp-content/uploads/2011/07/VOR-70-v3.pdf) 40° |
| Heel, `navigation.attitude.roll` | ±45° | [IMO MSC.363(92)](https://wwwcdn.imo.org/localresources/en/KnowledgeCentre/IndexofIMOResolutions/MSCResolutions/MSC.363(92).pdf) asks for heel "between the limits of ± 45 degrees", and [Plastimo's clinometer](https://www.marinecompasses.co.uk/45-degree-clinometer.html) has the same. [One from Weems & Plath](https://weatherbuffs.com/product_p/wpl-594000.htm) goes to 70°. No gauge uses it yet, since heel is one part of a value |
| Drive angle, `propulsion.*.drive.thrustAngle` | ±50° | The widest found on an outboard. [Honda's manuals](https://cdn.powerequipment.honda.com/marine/pdf/manuals/00X31ZZ36120.pdf) give 30°, 45° or 50° by model, [Yamaha](https://yamahaoutboards.com/outboards/115-30-hp/40-30-hp) up to 40°, and [Volvo Penta's IPS](https://www.volvopenta.com/about-us/news-page/2023/may/volvo-penta-introduces-all-new-ips-professional-platform/) 40°. A pod that turns further when docking goes off the end |
| Engine and coolant temperature | 40 to 120 °C | [VDO](https://vdo-webshop.nl/download_pdf/catalogi/algemeen/2014_vdo_marine_catalogue_en.pdf) and [Volvo Penta](https://www.volvopenta.com/-/media/volvopenta/parts/accessories/documents/accessories-catalog.pdf?v=vHRjPw). A cold engine sits at the bottom |
| Engine oil temperature | 50 to 150 °C | VDO. Volvo Penta's starts at 0 °C |
| Engine oil pressure | 0 to 10 bar | VDO and Volvo Penta. [Faria's](https://fariabeede.com/site_manuals/2023%20FMI%20Catalog%20-%20Full%20Spread%20REV%20B%200822.pdf), for the US, stop at 80 or 100 psi, which is 5.5 or 6.9 bar |
| Boost pressure | 0 to 3 bar | Volvo Penta. VDO's stops at 2 bar. Signal K doesn't say whether it is measured from the air's own pressure |
| Transmission oil pressure | 0 to 30 bar | VDO and Volvo Penta |
| Engine revolutions | 0 to 7000 rpm | Faria's outboard tachometer. Its others are 4000 for a diesel and 6000 for an inboard gas engine, so a diesel stays in the lower half |
| Rudder angle and its target | ±35°, zero at the bottom | The travel [SOLAS asks of a ship's rudder](https://www.irclass.org/media/1585/early-implementation-of-the-amendments-to-solas-regulation-ii-i29.pdf). VDO's rudder gauges go to 40° or 45° |
| Wind speeds | 0 to 100 kn | The scale of [a marine wind display](https://www.campbellsci.com.au/06206). The [record gust](https://wmo.int/asu-map?map=Wind_028) is 220 kn |
| Air pressure outside | 940 to 1060 hPa | [Weems & Plath's barometer](https://www.weems-plath.com/core/media/media.nl/id.64651/c.449809/.f?h=b098de223019acd3485f). [Fischer's](https://fischer-barometer.de/media/pdf/51/d9/6a/33_5pabseriesengl.pdf) starts at 960. The [records](https://wmo.int/sites/default/files/2025-07/Table_Records_25Jul2025.pdf) are 870 and 1083.8 |
| Air temperature outside | -25 to 50 °C | VDO, the only maker found with a dial for it |

Wind angles have a full circle because the wind can come from anywhere.

A ratio, such as engine load, trim or a battery's charge, runs from 0 to 100% without a default.

## Values with no default

| Value | Why |
| --- | --- |
| Battery and alternator voltage | A 12 V dial is 8 to 16 V and a 24 V dial 18 to 32 V, from VDO and Volvo Penta, and the path doesn't say which system it is. No 48 V dial was found |
| Exhaust temperature | A dry stack is far hotter than a wet hose. VDO's 100 to 900 °C is for the first, and nothing was found for the second |
| Fuel rate, fuel pressure and coolant pressure | They depend on the engine's size and kind. No dial labeled coolant pressure was found |
| Speed | Dials run from 0 to 12 kn up to 0 to 70 kn |
| Depth | It depends on the water. B&G's display has steps from 5 m to 200 m |
| Battery current, solar, chargers, inverters and shore power | They depend on the size of the system and the country |
| Rate of turn | [IMO](https://wwwcdn.imo.org/localresources/en/KnowledgeCentre/IndexofIMOResolutions/AssemblyDocuments/A.526(13).pdf) asks ships for at least ±30° a minute, and [Maretron](https://www.maretron.com/support/manuals/DSM570UM_1.8.3.pdf) offers ±30, ±100 or ±300 |
| Pitch, transmission oil temperature and battery temperature | Only one maker, or a limit of the equipment rather than a dial |
| Water and inside temperature, light, polar speed ratio | No source found. The last can pass 100% |
