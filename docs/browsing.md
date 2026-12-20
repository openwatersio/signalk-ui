# Adding an extension

How people find something to add, out of about 760 extensions. There's a [clickable design](../design/prototype/README.md) of these pages, using the real catalog.

## What other stores do

From their websites at phone size on 2026-12-20, so the apps themselves may differ: [App Store](research/screenshots/platforms/store-apple-phone.png), [Google Play](research/screenshots/platforms/store-google-play-phone.png), [Homey and Umbrel](research/screenshots/platforms/store-homey-umbrel-phone.png). Home Assistant's [marketplace](research/screenshots/platforms/ha-demo-14-marketplace.png) is from its demo, on a desktop.

- **The first page is a selection, not the catalog.** The App Store, Google Play, Homey and Umbrel all open on a few short groups such as staff picks, popular and new. You reach the rest by search or category. Home Assistant has a separate Discover tab next to its full list.
- **Every entry is the same few things:** an icon, a name, and one short line. At most there's one more detail, such as a rating or who made it.
- **The short line says what it does for you.** Umbrel has "Block ads on your entire network" and "High-performance photo and video backup solution".
- **There are few categories.** Umbrel sorts more than 400 apps into ten, in one menu.
- **One small mark shows what to trust,** such as Homey's "Official".
- **The page for one app follows the same order:** icon, name, short line, one large install button, pictures, then a description cut short with "more".

Home Assistant is the odd one out, with a table of downloads, stars, activity and type. It's useful for comparing, but it's the closest to what the stock Signal K store does.

## What our catalog has to work with

| What stores rely on | What the Signal K catalog has |
| --- | --- |
| An icon | 111 of 760 |
| A readable name | 319 have none, only a package name |
| One short line | Half are longer than 80 characters, and 557 of 760 mention Signal K itself |
| Useful categories | 239 are in "Utility" and 164 have no category |
| Popularity | 96 have download numbers |

A good layout isn't enough. The same design filled with this content would still be hard to read.

## Where the good content comes from

We start with our own overrides: names, short lines and categories for the extensions people are most likely to want. The draft is the [starter set](starter-set.md). Once the design has settled, we submit those upstream to each project as PRs.

## The pages

Pages use the full width of the window. Lists go from one column on a phone to six on a very wide screen, and the page for one extension puts its details beside the screenshots when there's room.

**First page.** Search, then four things:

1. **Popular:** the top extensions by the rule below, six on most screens and up to twelve on very wide ones.
2. **Categories:** the ten from the starter set.
3. **Recently updated:** the same number, from the starter set that have an icon, install and start in the registry's tests, and aren't marked beta or experimental. The catalog records when something was last updated, not when it first appeared, so there's no "New".
4. **All extensions:** everything, by name.

**Search** covers the whole catalog: names, short lines, descriptions, keywords and authors. Word order doesn't matter, "nodered" finds Node-RED, and one wrong letter is forgiven when nothing matches exactly.

**A category** lists starter set extensions first, then others whose catalog category clearly matches, most popular first. Extensions with no useful category show up only in search and All extensions. That's about half of them.

**One extension** shows its icon, name, short line and Install, then screenshots, the author's description, and a few facts.

**An extension without an icon** gets its category's icon on a plain background.

## What counts as popular

Extensions already on the boat are left out. The rest are scored on three numbers from the catalog, with equal weight: weekly downloads, GitHub stars, and how many other extensions recommend them. Each is put on a log scale and compared with the highest, so one huge number can't decide it alone.

Downloads can't be used alone because only 96 extensions have them, and the ones that ship with the server get downloaded with it.

On 2026-12-20 the top six are Derived Data, Charts Provider Simple, Victron Venus, Anchor Alarm, Tracks and InfluxDB 2.

## Not designed yet

- What happens after pressing Install, including the restart.
