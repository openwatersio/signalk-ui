# Design systems and references

Which component library and which design references suit this UI? It compares five design systems, and says what Home Assistant, Homey and Apple Home have in common.

- **Examined:** component lists, docs and repositories, [samples](#samples) of two screens in headless Chrome, Home Assistant's live demo, and the App Store screenshots of Homey and Apple Home, on 2026-12-20
- **Versions:** the libraries as they were that day. Ionic's look is that of version 9.
- **Informs:** [how it looks](../../design/look.md)

## Design systems on paper

Checked 2026-12-20 from component lists, docs and repositories. Nothing here has been built or tried. Theming hasn't been compared in depth: all five use CSS variables or can, and how well each one takes a night mode is for the samples to show.

| | Ionic | MUI | shadcn | Mantine | Web Awesome |
| --- | --- | --- | --- | --- | --- |
| Bottom bar | Yes | Yes | No | No | No |
| Slide-up panel | Yes | Yes | Yes | Drawer | Drawer |
| List rows | Yes | Yes | Yes | No | No |
| Menus | Popover, action sheet | Yes | Yes | Yes | Yes |
| Tree view | No | Separate package | No | Yes | Yes |
| Works outside React | Yes | No | No | No | Yes |
| License | MIT | MIT | MIT | MIT | MIT, with some parts paid |
| Commits in 13 weeks, bots included | 239 | 500 | 279 | 382 | 185 |
| Estimated size, JS + CSS, gzipped, including React where needed | 220 KB | 157 KB | 137 KB, before styles | 169 KB | 85 KB |

- **Ionic:** the company stopped selling its commercial products and says the open source framework stays supported.
- **Ionic's built-in look predates current iOS and Android.** Version 9 came out in August 2026 and its [announcement](https://ionic.io/blog/announcing-ionic-framework-9) doesn't mention a visual refresh. Current iOS and Android looks come from [separate themes](https://github.com/rdlabo-dev/ionic-theme-ios26) kept up almost entirely by one person. "Modular Ionic", which separates how it looks from how it behaves, is planned for Q2 2027.
- **shadcn:** the components are copied into the project, so there's no library to be abandoned, but fixes have to be pulled in by hand.

## Samples

The same two screens, the Add-ons list and one add-on's settings, built in Ionic, MUI and shadcn with the same content, colors and spacing. Each ran on a phone and a tablet size, in light, dark and night, in headless Chrome. They haven't been tried on a real device.

| | Ionic | MUI | shadcn |
| --- | --- | --- | --- |
| Reaches the look | Yes, by overriding it: about 50 lines of CSS, 42 forced overrides | Yes, through its theme | Yes, through its color variables and classes |
| Theming | Color variables, plus fixes for parts that ignore them | One theme file, plus a fix for switches at night | Color variables |
| Built by hand | Search field details, number fields | Nothing major | Bottom bar, list grouping |
| Phone behavior | Page transitions, action sheet, draggable panel | Draggable panel | Draggable panel |
| Size, JS + CSS, gzipped | 324 KB | 155 KB | 183 KB |

## What the three have in common

Observations, not decisions. Home Assistant was measured in its live demo at phone size. Homey and Apple Home are from their App Store screenshots, which show them at their best and don't show settings in any depth.

**One shape does most of the work.** An icon, a name, and the current state in smaller text underneath. Lights, doors, batteries and cars all use it. Because every tile is the same, everything lines up.

**Color is in the icon and means something.** Surfaces and text are neutral. An icon has color when the thing is on or active, and turns gray when it's off. Few other things on the page have color, so the ones that do stand out.

**Very few text sizes.** Weight and gray do most of the sorting: a bold name, a gray state. Home Assistant's dashboard is mostly four sizes: 20 px page title, 16 px section heading, 14 px name, 12 px state. Homey and Apple use a much larger, bold page title.

**Space separates groups, not lines.** A plain heading, its tiles close together, then a bigger gap. In Home Assistant that's 8 px between tiles and 24 px between sections.

**The page says what it is.** A title at the top left, and at most a few buttons at the top right: usually add, then a "…" menu for everything less common.

**Details open on top of the page.** Apple uses sheets, so you don't lose your place.

**Lists are plain rows.** Icon, name, a gray line underneath, and the value or a chevron on the right. Nothing else.

## Where they differ

| | Home Assistant | Homey | Apple Home |
| --- | --- | --- | --- |
| Surface | White cards with a thin border on near-white | White cards with a soft shadow on light gray | Translucent tiles over a photo |
| Feel | Plain and dense | Friendly and polished | Rich and atmospheric |
| Phone menu | Behind a menu button | Bottom bar with 5 items | Bottom bar with 3 items |
| Tablet menu | Sidebar | Bottom bar | Sidebar |
| Page title | Small, in a top bar | Large and bold | Large and bold |
