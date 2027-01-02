# Research

What we found out about Signal K, other products and the people who use them, by subject. The specs and feature pages say what was decided from it.

Each note is true as of the date of its evidence. A note is corrected when new evidence disproves it.

## Signal K

| Note | The question it answers | Evidence from |
| --- | --- | --- |
| [Signal K's admin UI](signal-k/admin-ui.md) | What does the stock admin UI do, page by page, and what can a new one add? | by 2026-12-20 |
| [Charts and map plugins](signal-k/charts-and-map-plugins.md) | What do the chart apps offer, what do plugins use from them, and how do other charting apps connect? | 2026-12-25 |
| [Platform constraints](signal-k/platform-constraints.md) | What can a plugin do on a released server? | by 2026-12-20, some by 2026-12-31 |
| [Signal K UI ecosystem](signal-k/signalk-ui-ecosystem.md) | What do KIP, Skip, Freeboard-SK and the other apps do, and how can each be extended? | 2026-12-20 |

## Comparable products

| Note | The question it answers | Evidence from |
| --- | --- | --- |
| [Comparable platforms](comparable-products/comparable-platforms.md) | How do Home Assistant and other extensible platforms arrange their UI, settings and add-ons? | 2026-12-20 to 2026-12-26 |
| [Marine displays](comparable-products/marine-displays.md) | How do Navico, Garmin, Raymarine, Victron and OpenBridge lay out their screens and alarms? | 2026-12-20 |

## Widgets and dashboards

| Note | The question it answers | Evidence from |
| --- | --- | --- |
| [Dashboard templates](widgets-and-dashboards/dashboard-templates.md) | What ready-made dashboards do marine displays ship, and what belongs on one for each situation? | 2026-12-27 to 2026-12-28 |
| [Gauge ranges](widgets-and-dashboards/gauge-ranges.md) | Where does each default range come from, and which values have no honest one? | 2026-12-22 to 2026-12-24 |
| [What the dashboards in KIP, Skip and Freeboard-SK do](widgets-and-dashboards/signal-k-dashboards.md) | What can their widgets do, what is around them, and how does Freeboard-SK behave in a frame? | 2026-12-24 to 2027-01-01 |
| [Widget formats](widgets-and-dashboards/widget-formats.md) | How do other apps and platforms define a widget? | 2026-12-22 to 2026-12-26 |
| [Widget layouts](widgets-and-dashboards/widget-layouts.md) | How could a widget be put together from parts? | 2026-12-28 |
| [Widget platforms](widgets-and-dashboards/widget-platforms.md) | How do Home Assistant, Grafana and others let people build widgets, and which reach native apps? | 2026-12-26 to 2026-12-30 |

## Alarms and connection

| Note | The question it answers | Evidence from |
| --- | --- | --- |
| [Disconnected clients](alarms-and-connection/disconnected-clients.md) | What happens when Signal K can't be reached, here and in other apps? | 2026-12-27 to 2026-12-30 |
| [Notifications](alarms-and-connection/notifications.md) | What does Signal K do with notifications, and how do ships, aircraft and hospitals handle theirs? | 2026-12-21 to 2026-12-30 |

## Plugins and settings

| Note | The question it answers | Evidence from |
| --- | --- | --- |
| [App stores](plugins-and-settings/app-stores.md) | How do app stores present what they have, and what does Signal K's catalog hold? | 2026-12-20 |
| [Plugin settings screens](plugins-and-settings/plugin-settings-screens.md) | Why do plugins write their own settings screens, and what would a declared form need? | 2026-12-22 |
| [Plugin settings survey](plugins-and-settings/plugin-settings-survey.md) | What does our form get wrong in the settings of the 100 most used plugins? | 2026-12-30 |
| [One Settings](plugins-and-settings/settings-and-plugin-config.md) | How could plugins be reached from Settings, and where does a preference belong? | 2026-12-28 to 2026-12-29 |
| [Settings pages as schemas](plugins-and-settings/settings-as-schemas.md) | Which settings pages can the web and native apps draw from one file, and what stops the others? | 2026-12-30 to 2026-12-31 |

## Appearance

| Note | The question it answers | Evidence from |
| --- | --- | --- |
| [Design systems](appearance/design-systems.md) | Which component libraries and design references suit this UI? | 2026-12-20 |
| [Typefaces](appearance/typefaces.md) | Which fonts suit numbers read from across a cockpit? | by 2026-12-28 |
| [Type, spacing and alignment inside a widget](appearance/widget-type-and-spacing.md) | How should a widget set its numbers and words, so that they are balanced and hold still while their values change? | 2026-12-31 |

## Writing a note

1. Name the note for its subject, in lowercase words with dashes and without a number, date, version or status. Put it in its subject's folder. If a note on that subject exists, add to it.
2. Start with the title and the question it answers, then three lines. Mark what is inferred and what wasn't verified.

   ```markdown
   - **Examined:** what was read, run or tried, and how, on 2026-12-22. Nothing was run.
   - **Versions:** KIP 4.8.5 and signalk-server 2.38.0
   - **Informs:** [the widget spec](../../specs/widgets.md)
   ```

3. Write what was found and what follows from it. Put a design in [proposals](../proposals), a decision in the spec or feature page it changes, and the order of work in the [roadmap](../ROADMAP.md).
4. Put pictures and data in a folder with the note's own name, beside it. Keep manuals and product images we can't redistribute in a folder named `local` inside that one. Git ignores it.
5. Link to other notes by title, for what they cover. Don't say which came first.
6. When new research disproves a note, correct that note in the same pull request and date the new evidence, here too. Leave no "previously" behind.
7. A deferred decision is a row in the spec's open decisions with a link to the note, and the note links back to the spec.
8. Add the note to the list above, in alphabetical order by filename.

`npm test` fails on a broken link between docs, a name here that starts with a digit, a note without the three lines at its top, or a note this page doesn't list with the same dates.
