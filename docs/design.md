# Design guidelines

Rules for how the UI is laid out and worded. [How it looks](look.md) covers the references and the visual direction; this page is what to check a screen against before it ships.

Each rule is a pattern that holds everywhere, with an example of where it applies. When feedback on one screen shows a gap, the rule it belongs to is sharpened, or a new one is added when it fits none. A rule that names a single screen is not finished.

## Show the thing

- **A choice between things that look different is made from pictures of them.** Someone picking a widget, a size, a background or a layout sees each option drawn as it will appear, with real or sample content. Words alone are for choices that have no look, such as a unit.
- **A preview stays in view while its settings change.** What is being configured is pinned above the form that configures it, and follows every change as it is made.
- **Variations are shown side by side with one selected.** Where a thing comes in a few forms, all of them are drawn together and touching one chooses it. A separate control that names the forms is not needed.

## Repeated things match

- **Items in a grid or list are the same size.** Every cell holds the same shape, whatever it stands for. Where the things themselves differ in size, each is drawn at a size they all share.
- **Text in the same place is the same length.** Descriptions, labels and names that repeat down a list or across a grid take the same number of lines. One that runs longer than its neighbors is rewritten, not wrapped.
- **The same value keeps its size as it changes.** A number does not grow or shrink as its digits come and go. Sizes are set for the longest value expected, and digits are tabular.
- **One rule decides what every instance shows.** Where the same kind of thing appears several times on a screen, what each shows follows from one rule a person could guess, such as "the longest name that fits". Two neighbors never differ for a reason that can't be seen.

## Words

- **Names are what a person would say.** "Apparent wind speed", not "Wind › Speed apparent". A name is built from how the data is organized only when the result reads as speech.
- **Names come from rules, not lists.** A name or abbreviation for every value is made by a rule that also covers values nobody has seen yet. A list is kept only for what a rule can't produce, such as the abbreviations sailors already know.
- **Short forms are used where the full one doesn't fit, and nowhere else.** An abbreviation saves room. Where there is room, the whole word is clearer.
- **Text does not break at random.** A label stays on one line, or breaks where a reader would pause. Where it can't fit, it gets a shorter form before it is cut off.

## Forms

- **A form looks like the settings around it.** Grouped rows, with the label on the left and the control on the right, on one line. A control gets a line of its own only when its content needs the width.
- **One choice from a list is a dropdown in a row.** A setting that takes one value from a list of words, such as the colors or a unit preset, is a row with its name and a dropdown, not a list of every option on the page. An option can carry a line under it in the dropdown, such as what it means or what it shows.
- **Something that can't change can still be edited, into a new one.** Rather than a button to make a copy first, the page opens ready to edit, and saving makes the new thing. The save button appears only once something has changed, and saving asks for the new name, empty, rather than suggest one such as "X copy" that says nothing.
- **A menu doesn't end with a divider.** A divider goes between groups of items, never after the last one.
- **The data's own settings are the defaults.** What a value's metadata already says, such as its unit, range and name, is not asked again. A form asks only for what can't be known.
- **Rarely changed options are out of the way.** They sit in a section that is closed until someone wants it, and that opens by itself when one of them is already set.
- **One sign per action.** A row that opens something shows a chevron, and no word saying the same. A control is not labeled twice.

## Moving around

- **A page has something to do on it.** A screen that only repeats what the choice that led to it already shows isn't worth opening. What helps someone choose, such as a sample of each option, goes in the choice itself.
- **What changes things for everyone is in Settings.** A personal page, such as Preferences, holds each person's own choices, with enough of each option shown to choose. Changing what everyone shares, such as the presets and the default, happens under Settings, and the personal page links admins there.
- **Every step has a way back.** A flow of several steps lets someone return to the step before without losing the rest, and close from any step.

## Surfaces

- **Text is readable over whatever is behind it.** A surface that opens over other content, such as a menu over a form or a form over a photo, is opaque enough that nothing behind shows through its words.
