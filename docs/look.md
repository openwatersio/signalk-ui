# How it looks

## What good looks like

Home Assistant, [Homey](https://homey.app) and Apple Home are the references.

- Mobile first
- Simple, clean, well-organized interfaces
- Beautiful typography and spacing
- Familiar UI elements
- Common actions are prominent, secondary actions are behind context menus

## Direction

- **Homey is the starting point**, but not something to copy exactly.
- **Design with themes in mind.** Themes themselves come later and aren't a priority, but designing for them keeps the interface flexible.

## Choosing a design system

**We're using [shadcn](https://ui.shadcn.com).** It's not a strong preference over MUI, since both reach the look. shadcn seems to have the most momentum, and its [Blocks](https://ui.shadcn.com/blocks) are good inspiration for people building extensions.

What comes with that choice:

- There's no bottom bar or tree view, so we build or find those.
- It only works with React. Extensions built with other tools need another way to match, such as shared colors and spacing.
- The components are copied into the project, so we pull in fixes ourselves.

What we judge them on, most important first:

1. **Good on phones and tablets first.** Touch-sized controls, a bottom bar, panels that slide up.
2. **Has the familiar pieces we need.** Lists, settings forms, context menus, search, a tree view.
3. **Easy to theme.** Colors, corners, spacing and type change in one place, including for a night mode.
4. **Extensions can use it too**, even if they're built with different tools.
5. **It will last.** Actively maintained, with a license that works for an open source project.
6. **Light enough** for a Raspberry Pi and an old tablet.
7. **Can look like our own thing.**

### On paper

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
- **Ionic's built-in look is dated.** Version 9 came out in August 2026 and its [announcement](https://ionic.io/blog/announcing-ionic-framework-9) doesn't mention a visual refresh. Current iOS and Android looks come from [separate themes](https://github.com/rdlabo-dev/ionic-theme-ios26) kept up almost entirely by one person. "Modular Ionic", which separates how it looks from how it behaves, is planned for Q2 2027.
- **shadcn:** the components are copied into the project, so there's no library to be abandoned, but fixes have to be pulled in by hand.

### Samples

The same two screens, the Extensions list and one extension's settings, built in Ionic, MUI and shadcn with the same content, colors and spacing. Each ran on a phone and a tablet size, in light, dark and night, in headless Chrome. They haven't been tried on a real device.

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

**The page says what it is.** A title at the top left, and at most a few buttons at the top right: usually add, then a "…" menu for everything less common, notifications and the account menu. Those three are on every page. The bar they sit in stays put while the page scrolls under it, and shows a small title once the large one is gone. The "…" menu always has Restart.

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

## What's different on a boat

- **Sunlight and night.** Text over a photo or on translucent tiles is harder to read in either.
- **Distance.** Small state text works on a phone in your hand. It doesn't on a display at the helm.
- **Numbers matter more than on and off.** Depth, wind and voltage need the number to be the biggest thing in the tile, not the second line.

## Screenshots

Third-party images, kept locally and not in the repo: [Home Assistant](research/screenshots/platforms/look-home-assistant-phone.png), [Homey](research/screenshots/platforms/look-homey-phone.png), Apple Home on [phone](research/screenshots/platforms/look-apple-home-phone.png) and [tablet](research/screenshots/platforms/look-apple-home-tablet.png).
