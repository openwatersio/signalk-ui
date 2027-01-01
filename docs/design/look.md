# How it looks

## What good looks like

Home Assistant, [Homey](https://homey.app) and Apple Home are the references. What they share, and how they differ, is in [design systems and references](../research/appearance/design-systems.md).

- Mobile first
- Simple, clean, well-organized interfaces
- Beautiful typography and spacing
- Familiar UI elements
- Common actions are prominent, secondary actions are behind context menus
- A list marks that something is wrong with one icon, the same for every kind of problem. The page it leads to says what is wrong
- Color is for what someone can act on, and used sparingly even then. A problem nobody can do anything about stays gray

## Direction

- **Homey is the starting point**, but not something to copy exactly.
- **Design with themes in mind.** Themes themselves come later and aren't a priority, but designing for them keeps the interface flexible.

## Choosing a design system

**We're using [shadcn](https://ui.shadcn.com).** It's not a strong preference over MUI, since both reach the look. shadcn seems to have the most momentum, and its [Blocks](https://ui.shadcn.com/blocks) are good inspiration for people building plugins.

What comes with that choice:

- There's no bottom bar or tree view, so we build or find those.
- It only works with React. Plugins built with other tools need another way to match, such as shared colors and spacing.
- The components are copied into the project, so we pull in fixes ourselves.

What we judged them on, most important first, with the comparison in [the research](../research/appearance/design-systems.md):

1. **Good on phones and tablets first.** Touch-sized controls, a bottom bar, panels that slide up.
2. **Has the familiar pieces we need.** Lists, settings forms, context menus, search, a tree view.
3. **Easy to theme.** Colors, corners, spacing and type change in one place, including for a night mode.
4. **Plugins can use it too**, even if they're built with different tools.
5. **It will last.** Actively maintained, with a license that works for an open source project.
6. **Light enough** for a Raspberry Pi and an old tablet.
7. **Can look like our own thing.**

## What's different on a boat

- **Sunlight and night.** Text over a photo or on translucent tiles is harder to read in either.
- **Distance.** Small state text works on a phone in your hand. It doesn't on a display at the helm.
- **Numbers matter more than on and off.** Depth, wind and voltage need the number to be the biggest thing in the tile, not the second line.
