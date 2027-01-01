# Widget platforms: how other dashboards implement their widgets

How do Home Assistant, Grafana and similar platforms build widgets underneath? It asks what a widget is technically, how third parties add one, how it binds to data, how its settings are edited, how it is sized and themed, whether it reaches native apps and phone home screens, and what each platform's maintainers say went well or badly.

- **Examined:** official documentation, source code and maintainers' own posts, linked inline, on 2026-12-26. Signal K's proposal for readings that expire was read by 2026-12-30. Nothing was run.
- **Versions:** the commit in a link to source code. A link to a branch, such as `main` or `develop`, was read as that branch stood on 2026-12-26.
- **Informs:** [the widget spec](../../specs/widgets.md), and the discussion of a shared format in [issue 91](https://github.com/openwatersio/signalk-ui/issues/91)

A sentence marked **Inference** is a judgment of this note's, and so is all of [section 11](#11-what-this-means-for-signalk-ui). [Section 12](#12-not-verified) lists what could not be checked.

This note covers the mechanics, and the costs each platform has recorded. The formats themselves and the open specifications are in [Widget formats](widget-formats.md), and Home Assistant as a product is in [Comparable platforms](../comparable-products/comparable-platforms.md).

## Summary

- **A widget is one of three things:** a definition the host draws, code the host loads into its page, or a page in a frame. Every platform here that lets third parties add widgets does it with code or a frame. Every platform whose widgets are drawn by more than one kind of client, a native app or a phone's home screen among them, does it with definitions from a closed list. Code reaches a native screen only where it is written for that one host: QML for Victron's GUI, and Swift for WilhelmSK.
- **Home Assistant's built-in cards are plain data, and that is what let one developer draw them natively** on iPhone, Apple TV, Apple Watch and CarPlay in December 2026. Custom cards are JavaScript and are left out of all four. What Home Assistant doesn't publish as data had to be written again in Swift: state formatting, each card's default size, the theme's CSS and the code that generates dashboards.
- **Datadog and openHAB sitemaps go furthest.** Datadog draws the same widget definitions natively on iOS, with formatting, scale and color worked out once on a server the web shares. openHAB's server evaluates a sitemap's visibility and color rules and sends each client the result, and six kinds of native client draw it.
- **Code widgets break when the host changes, on every platform that has them.** Grafana took from version 9 to version 12 to remove AngularJS, and migrated five panels automatically. Node-RED's Dashboard 2 carries over no third-party widget from Dashboard 1. Home Assistant found that 37 of the 60 most-downloaded custom cards needed changes after one change to entity naming.
- **No platform sandboxes code widgets and kept doing so.** Grafana built a frontend sandbox, published an escape from it on 2026-12-22, and is removing it. Home Assistant, ThingsBoard, Node-RED and Skip's proposal all run widget code with the page's privileges.
- **Declarative formats pay in three ways:** native clients lag the server by months, the vocabulary is closed so something is always missing, and each platform still needs a way out, which is a web page every time.
- **Where a value's unit, range and thresholds live differs.** Grafana lets the data source supply them, and Datadog takes the unit from the metric. Home Assistant keeps a gauge's range and thresholds in each card. Signal K's metadata already holds all of it.
- **Datadog is the only platform found whose home-screen widget shows a widget from a dashboard.** Home Assistant, openHAB and Victron each configure phone widgets separately from their dashboards.

## 1. Three kinds of widget

| A widget is | Platforms | Reaches a native client |
| --- | --- | --- |
| A definition the host draws | Home Assistant built-in cards, openHAB sitemaps, Datadog, WidgetKit, Android App Widgets, Wear Tiles, Adaptive Cards, CZone on a chartplotter, espOS HMI Designer, WilhelmSK layouts | Yes, in every case |
| A definition in the web's own vocabulary | openHAB Main UI widgets, Kibana's Vega panels | No. Only a browser draws it |
| Code the host loads | Home Assistant custom cards, Grafana panel plugins, Node-RED Dashboard 2 widgets, ThingsBoard widgets, Kibana embeddables, Skip's proposal, Victron gui-v2 plugins, WilhelmSK gauges | Only gui-v2 and WilhelmSK, where the code is written in the one host's own toolkit |
| A page in a frame | Plotter Extensions, Datadog's `iframe` widget and embedded apps, KIP's embed widget, EmpirBus, chartplotter HTML5 apps | Only inside a web view |

## 2. Home Assistant

Included because it is the largest open dashboard with both kinds of widget, and because its iOS app began drawing dashboards natively the week this was written.

### What a card is

- **The model is nested plain data.** A dashboard holds views, a view holds sections, and a section holds cards. A card is `{type, grid_options, visibility, …}` with any other keys its type reads ([card.ts](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/data/lovelace/config/card.ts), [section.ts](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/data/lovelace/config/section.ts)).
- **A built-in type maps to an element by a naming rule.** `type: gauge` becomes the tag `hui-gauge-card`, from a fixed list of types. `type: custom:x` looks up the custom element `x`, and shows an error card if it isn't defined after two seconds ([create-element-base.ts](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/panels/lovelace/create-element/create-element-base.ts)).
- **The server stores card config without checking it.** Saving accepts any dictionary ([websocket.py](https://github.com/home-assistant/core/blob/32db696c601cb7eb55aee3c0a60841aac0af3ec4/homeassistant/components/lovelace/websocket.py)). The frontend checks in two places: `setConfig` throws on fatal problems when a card is drawn, and a stricter structure runs in the editor, where a failure only turns the visual editor off ([hui-gauge-card-editor.ts](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/panels/lovelace/editor/config-elements/hui-gauge-card-editor.ts)).
- **No machine-readable schema of a card's config was found.** The declaration is TypeScript interfaces in [types.ts](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/panels/lovelace/cards/types.ts). The native renderer's author wrote [a script](https://github.com/bgoncal/HADashboardKit/blob/8d73bd7168eaf1ae40a895055ac3d4c1f95d410c/Scripts/frontend_schema.py) that reads option names out of those files, so that a test fails when the frontend adds one.

### Third-party cards

- **A custom card is a JavaScript module loaded into the page** as a dashboard resource, and "Resources are loaded for all dashboards" ([resources](https://contributors.home-assistant.io/frontend/custom-ui/resources/)).
- **Distribution is the Marketplace,** built into Home Assistant since 2026.11 on the catalog HACS used. A version is a GitHub release tag, and a card can name a minimum Home Assistant version ([Marketplace](https://contributors.home-assistant.io/marketplace/), [releases](https://contributors.home-assistant.io/marketplace/guides/releases/)). No maximum version or API version was seen.
- **There is no sandbox and no review.** "It can access your home, your data, and the system that runs Home Assistant", and "Nothing published in the Marketplace is tested, audited, or supported by the Home Assistant project" ([Marketplace integration](https://www.home-assistant.io/integrations/marketplace/)).
- **The stable surface is small, and the host's own elements are outside it.** "Nothing in the frontend repository lists `ha-*` elements as supported, or promises that they stay the same" ([custom UI](https://contributors.home-assistant.io/frontend/custom-ui/)).
- **A supported API is starting.** [`@home-assistant/frontend-sdk`](https://github.com/home-assistant/frontend/pull/57099) merged on 2026-12-21, because "Custom cards, badges, features and panels have no stable way to read Home Assistant's data." Its README says that "The API isn't stable before version 1.0.0" ([README](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/packages/frontend-sdk/README.md)).

### Binding to data

- **A card names an entity, and the entity supplies name, icon, unit and precision.** The gauge's unit defaults to the entity's ([gauge card](https://www.home-assistant.io/dashboards/gauge/)), and decimals come from the entity registry ([format_number.ts](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/common/number/format_number.ts)).
- **Range and thresholds live in the card.** The gauge has `min`, `max` and `segments: [{from, color}]`, and reads neither from the entity ([hui-gauge-card.ts](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/panels/lovelace/cards/hui-gauge-card.ts)). **Inference:** two gauges of one sensor are each set up by hand and can disagree.
- **Formatting happens in the client.** The server sends a raw state, and `hass.formatEntityState` and its relatives apply language, number format, time zone and units ([hass object](https://contributors.home-assistant.io/frontend/reference/hass-object/)).
- **Templates are rare on purpose.** Among built-in cards only Markdown subscribes to server-rendered templates ([hui-markdown-card.ts](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/panels/lovelace/cards/hui-markdown-card.ts)). A maintainer's open proposal replaces most uses with declarative `rules`, a list of conditions and the options they change, applied by the container so that a card needs no logic: "Rules would be the default way, with a visual editor and no code, and templates the advanced one" ([architecture discussion 1515](https://github.com/home-assistant/architecture/discussions/1515)).

### Settings

- **A card's form is a schema of typed selectors,** from `getConfigForm()`, or an editor element the card writes, from `getConfigElement()` ([card editor](https://contributors.home-assistant.io/frontend/custom-ui/card-editor/)). Of the built-in card files, 54 define an editor element and 2 a form schema.
- **Selectors are one vocabulary** of about 65 types shared by cards, automations and blueprints: entity, attribute, number, icon, unit of measurement and so on ([selector.ts](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/data/selector.ts)).
- **The form schema is meant to travel.** A comment on its `visible` condition reads "Serializable so it can be shared with the backend and other renderers" ([ha-form types](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/components/ha-form/types.ts)), and the iOS app draws those forms natively.
- **The host adds tabs for layout, actions and visibility to every card,** so no card writes them ([frontend pull request 56700](https://github.com/home-assistant/frontend/pull/56700)).
- **The picker starts from real data.** `getStubConfig(hass, entities, entitiesFallback)` picks a working first config from the person's own entities, and feeds the preview.

### Layout and theme

- **Sections have 12 columns and rows of 56 px.** A card's `getGridOptions()` gives its default, least and greatest size, and the person's choice is saved on the card as `grid_options` ([card](https://contributors.home-assistant.io/frontend/custom-ui/card/)).
- **The grid changed after release,** from rows of 66 px to 56 px and to three times as many columns, with a migration ([dashboard chapter 2](https://www.home-assistant.io/blog/2024/07/26/dashboard-chapter-2/)).
- **Why sections replaced masonry:** "we realized that the Masonry layout, compatibility with multiple screen sizes, and easy “drag and drop” rearrangement of cards cannot co-exist" ([dashboard chapter 1](https://www.home-assistant.io/blog/2024/03/04/dashboard-chapter-1/)).
- **Visibility belongs to the host.** Any card, badge or section takes a list of conditions on state, screen size, user and more, evaluated outside the card ([validate-condition.ts](https://github.com/home-assistant/frontend/blob/3239b976e02b13dc81ab8812b987f9db01839b85/src/panels/lovelace/common/validate-condition.ts)).
- **A theme is a named set of CSS custom properties,** with light and dark modes ([theming](https://contributors.home-assistant.io/frontend/architecture/theming/)). A custom card follows it only by using the variables.

### Native clients

- **The phone apps show the web frontend in a web view** ([Apple architecture](https://contributors.home-assistant.io/companion/apple/architecture/), [Android frontend screen](https://contributors.home-assistant.io/companion/android/frontend-screen/)).
- **A native renderer merged into the iOS app on 2026-12-22.** [Pull request 6475](https://github.com/home-assistant/iOS/pull/6475): "the home and the user's dashboards are drawn natively, with no web view." It is for TestFlight only. Within three days the same parsed dashboards reached [CarPlay](https://github.com/home-assistant/iOS/pull/6514), the [Apple Watch](https://github.com/home-assistant/iOS/pull/6519), for the home dashboard only, and a new [Apple TV app](https://github.com/home-assistant/iOS/pull/6520). The renderer is a separate package, [HADashboardKit](https://github.com/bgoncal/HADashboardKit), under the lead iOS developer's own account.
- **Custom cards are not drawn.** The app's warning says "Custom cards, like the ones from the Marketplace, aren't supported" ([strings](https://github.com/home-assistant/iOS/blob/ba87dc3ea9dbafa99f7fe08e7899b79f7164433e/Sources/App/Resources/en.lproj/Localizable.strings)). On a phone an unknown card is a placeholder that names it. On a television "Custom cards are left out, since only a browser runs their code" ([TV kit](https://github.com/bgoncal/HADashboardKit/blob/8d73bd7168eaf1ae40a895055ac3d4c1f95d410c/Docs/HADashboardTVKit.md)).
- **The parser keeps what it doesn't know.** "A card, badge, feature, row or element type with no model is kept in its place as `.unknown`, with its `type` and its whole configuration in `raw`" ([HADashboardKit](https://github.com/bgoncal/HADashboardKit)).
- **Each surface degrades its own way.** On a watch, "What has no place on a watch is left out, with its heading, rather than named in its place: maps, graphs, web pages, custom cards" ([watch kit](https://github.com/bgoncal/HADashboardKit/blob/8d73bd7168eaf1ae40a895055ac3d4c1f95d410c/Docs/HADashboardWatchKit.md)). In a car, "A card that is about entities is shown as those entities, whatever it draws on a phone" ([CarPlay builder](https://github.com/home-assistant/iOS/blob/ba87dc3ea9dbafa99f7fe08e7899b79f7164433e/Sources/CarPlay/Templates/Dashboards/CarPlayDashboardContentBuilder.swift)).
- **What had to be written again in Swift,** because Home Assistant has it only as web code: state formatting, as a package that "Writes an entity's state and attributes as the frontend does"; a [table of each card's default size](https://github.com/bgoncal/HADashboardKit/blob/8d73bd7168eaf1ae40a895055ac3d4c1f95d410c/Sources/HADashboardUIKit/Layout/HADashboardCard+GridSize.swift); a [parser for theme CSS](https://github.com/bgoncal/HADashboardKit/tree/8d73bd7168eaf1ae40a895055ac3d4c1f95d410c/Sources/HADashboardRuntimeKit/Theme), with `calc`, `color-mix`, gradients and shadows; and each built-in strategy, which is code that generates a dashboard, [ported by hand](https://github.com/bgoncal/HADashboardKit/blob/8d73bd7168eaf1ae40a895055ac3d4c1f95d410c/Docs/HADashboardStrategiesKit.md).
- **The native sizes differ from the web's on purpose** for some cards: "here they are as tall as what they show, which is what keeps a large text size from being cut off."
- **Home-screen widgets don't use card config.** On iOS they are built from a separate model: "Items that appear in widgets, the watch, CarPlay, and Shortcuts share one model, `MagicItem`" ([targets](https://contributors.home-assistant.io/companion/apple/targets/)). Android keeps a database table for each kind of widget ([StaticWidgetEntity.kt](https://github.com/home-assistant/android/blob/e6229d168963f891de32c2d56bba223483a32cb3/common/src/main/kotlin/io/homeassistant/companion/android/database/widget/StaticWidgetEntity.kt)). They refresh "roughly every 15 minutes at best" on iOS ([iOS widgets](https://companion.home-assistant.io/docs/integrations/iOS-widgets)).
- **No Android equivalent of the native renderer was found.** On a request for native dashboards on Wear OS, a member wrote "I'm not sure how this is even feasible watches lack proper webview support" ([android issue 5470](https://github.com/home-assistant/android/issues/5470)).

### What went well and badly

- **Handing every card the whole state was the main cost.** The documented contract gives a custom card a new `hass` object on every change anywhere. [Pull request 57067](https://github.com/home-assistant/frontend/pull/57067), merged 2026-12-18, has built-in cards subscribe to the entities they show, and rebuilds the whole object only while a custom card is on screen. The author's benchmark, with 5,000 entities and a processor slowed six times, goes from 2,330 ms of script time to a target of 71 ms ([pull request 56696](https://github.com/home-assistant/frontend/pull/56696)).
- **Breakage is counted.** For one change to entity naming, maintainers surveyed the 60 most-downloaded custom cards: "37 of the top 60 need migrating (64% of downloads). 1 is already done" ([frontend issue 51686](https://github.com/home-assistant/frontend/issues/51686)). In December 2026 a new editor API removed a method that custom cards called only for its side effect, the editor of a popular card stopped opening, and the method went back: "The new editor API is not final yet, so I put the method back to avoid breaking them" ([pull request 56998](https://github.com/home-assistant/frontend/pull/56998)).
- **Card features went well.** A feature is a small control that any card can host, and the design guidance is "Add a feature before you add a new card" ([dashboard design](https://contributors.home-assistant.io/design/dashboards/)).
- **Moving from masonry to sections isn't automatic.** Old cards land in an "Imported cards" area to be dragged into place, and "you cannot migrate a sections view type into another view type" ([views](https://www.home-assistant.io/dashboards/views/)).

## 3. Grafana

Included because it has the most developed model of how a value gets its unit, range and thresholds, and the longest record of what a code plugin system costs.

### What a panel is

- **A dashboard is JSON, in a schema that separates a panel from its place.** In version 2, on by default since 13.0, `elements` holds panels, and layouts hold items that point at one by name ([dynamic dashboards](https://grafana.com/whats-new/2026-04-08-dynamic-dashboards-is-now-generally-available/), [dashboard_spec.cue](https://github.com/grafana/grafana/blob/135da22061b1e665b8e7871186b179b2923ca87d/apps/dashboard/kinds/v2/dashboard_spec.cue)). The reasons given for replacing the old one include "Noisy diffs: Even the smallest UI tweak can trigger massive JSON changes" and "Blurry boundaries: There's a lack of clear separation between panel-specific settings and overall dashboard configuration" ([blog](https://grafana.com/blog/dynamic-dashboards-grafana-12/)).
- **A panel's own options are untyped.** The dashboard schema checks `fieldConfig`, and not a plugin's `options`.
- **A panel plugin is a JavaScript module loaded into the host's page.** "SystemJS lazily loads the plugin's `module.js` file", and the plugin "inherits the version of the `@grafana` packages that the Grafana application is using" ([dependencies](https://grafana.com/developers/plugin-tools/key-concepts/npm-dependencies)). Built-in panels use the same `PanelPlugin` class.
- **What the host shares with plugins is large:** React, `@grafana/data`, `@grafana/ui`, d3, lodash, rxjs, jQuery and internal modules ([sharedDependencies.ts](https://github.com/grafana/grafana/blob/135da22061b1e665b8e7871186b179b2923ca87d/public/app/features/plugins/loader/sharedDependencies.ts)).
- **An attempt at versioned schemas was dropped.** Thema and Kindsys, which checked compatibility between schema versions mechanically, were [removed in March 2024](https://github.com/grafana/grafana/pull/84499).

### Third parties

- **Plugins are signed, and a signature says who published the code,** not what it may do ([plugin signatures](https://grafana.com/docs/grafana/latest/administration/plugin-management/plugin-sign.md)). Compatibility is a semver range in `plugin.json` ([reference](https://grafana.com/developers/plugin-tools/reference/plugin-json)).
- **The frontend sandbox is being removed.** It ran plugin code in a separate JavaScript realm. Grafana decided "not to progress this feature to general availability", deprecated it in 13.3, and intends to remove it in 13.4 ([notice](https://grafana.com/whats-next/2026-10-27-the-plugin-frontend-sandbox-is-now-deprecated-and-will-be-removed-in-grafana-v134/)). An [escape from it](https://grafana.com/security/security-advisories/cve-2026-110329/) was published on 2026-12-22, in an advisory that states the trust model: "a non-sandboxed plugin already executes in the host realm by design".
- **Removing AngularJS took from version 9 to version 12.** It was deprecated in 9, due for removal in 10, delayed a year, off by default in 11, and [removed in 12.0](https://grafana.com/whats-new/2025-05-05-removal-of-angular/) in May 2025. On the delay: "it was still too difficult for Grafana users to understand how they might be impacted" ([blog](https://grafana.com/blog/removal-of-angularjs-support-in-grafana-what-you-need-to-know/)). Five core panels migrated automatically. For any other, "You will need to select and configure a replacement plugin manually" ([blog](https://grafana.com/blog/angularjs-support-will-be-removed-in-grafana-12-what-you-need-to-know/)).
- **Upgrading the host's React upgraded every plugin's.** "Grafana shares a single React instance with all loaded plugins at runtime" ([migration guide](https://grafana.com/developers/plugin-tools/migration-guides/update-from-grafana-versions/migrate-12_x-to-13_x)).
- **A saved panel is migrated by code inside its plugin.** `setMigrationHandler` runs when the saved plugin version differs from the installed one, and "runs on every panel load until the user manually edits and saves the panel" ([migration handler](https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/migration-handler-for-panels)). **Inference:** only a host that can run that JavaScript can upgrade a saved panel.

### Binding to data

- **Queries return data frames,** which are columns called fields, each with a `config` ([dataFrame.ts](https://github.com/grafana/grafana/blob/135da22061b1e665b8e7871186b179b2923ca87d/packages/grafana-data/src/types/dataFrame.ts)).
- **Field config is one vocabulary for every panel:** `displayName`, `unit`, `decimals`, `min`, `max`, `mappings`, `thresholds`, `color` and `custom` for a panel's own.
- **The data source can supply it.** The same structure is in the [data source SDK](https://github.com/grafana/grafana-plugin-sdk-go/blob/main/data/field_config.go), and the documentation gives the purpose: "you could configure Grafana to automatically set the unit provided by the data source" ([data frames](https://grafana.com/developers/plugin-tools/key-concepts/data-frames)). The type also has a `writeable` flag: "True if data source can write a value to the path."
- **Precedence runs panel defaults, then the data source, then override rules.** From [fieldOverrides.ts](https://github.com/grafana/grafana/blob/135da22061b1e665b8e7871186b179b2923ca87d/packages/grafana-data/src/field/fieldOverrides.ts): "Anything in the field config that's not set by the datasource will be filled in by panel's field configuration". **Inference:** a person who sets a unit in a panel's ordinary options sees no change when the source sent one, and has to know to add an override.
- **Overrides are rules,** `{matcher, properties}`, matching fields by name, pattern or type. Any option a panel registers can be a default or an override with no work from the plugin ([field overrides](https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/field-overrides)).
- **Thresholds are steps with a lower bound and a color,** absolute or as a percentage of min to max ([thresholds.ts](https://github.com/grafana/grafana/blob/135da22061b1e665b8e7871186b179b2923ca87d/packages/grafana-data/src/types/thresholds.ts)). A step has no meaning such as warning or alarm in the documented model.
- **Units are a catalog in frontend code** ([categories.ts](https://github.com/grafana/grafana/blob/135da22061b1e665b8e7871186b179b2923ca87d/packages/grafana-data/src/valueFormats/categories.ts)). A unit labels and scales a value. The knots unit appends "kn" to the number it is given, and converts nothing. Formatting runs in the browser, in [displayProcessor.ts](https://github.com/grafana/grafana/blob/135da22061b1e665b8e7871186b179b2923ca87d/packages/grafana-data/src/field/displayProcessor.ts).
- **Saved colors are names resolved against the theme,** such as `green` and `semi-dark-red`. A hex color is returned as given, so it doesn't follow light and dark ([createVisualizationColors.ts](https://github.com/grafana/grafana/blob/135da22061b1e665b8e7871186b179b2923ca87d/packages/grafana-data/src/themes/createVisualizationColors.ts)).

### Settings

A plugin declares its options with a builder, and "Grafana builds an options editor for you and displays it in the panel editor sidebar" ([tutorial](https://grafana.com/developers/plugin-tools/tutorials/build-a-panel-plugin)).

```ts
export const plugin = new PanelPlugin<SimpleOptions>(SimplePanel).setPanelOptions((builder) => {
  return builder
    .addBooleanSwitch({ path: 'showSeriesCount', name: 'Show series counter', defaultValue: false })
    .addRadio({
      path: 'seriesCountSize',
      name: 'Series counter size',
      defaultValue: 'sm',
      settings: { options: [{ value: 'sm', label: 'Small' }] },
      showIf: (config) => config.showSeriesCount,
    });
});
```

**Inference:** the declaration is nearly data. `showIf` is a function and a custom editor is a React component, so the form can't be read without running the plugin.

### Layout

- **The custom grid has 24 columns and rows of 30 px.** The automatic grid has no positions: it takes a least column width, a greatest column count and a row height, and "You can't make manual changes to this layout" ([create a dashboard](https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/create-dashboard.md)).
- **The host hands a panel its width and height in pixels.** A panel never sees grid units.
- **A panel, a row or a tab can repeat for each value of a variable.** The saved JSON holds one panel and `repeat: {mode: "variable", …}`, and the copies are made when it is drawn. The documented limits: "Generated panels can't be edited: Only the source panel is editable", and "Layout changes don't persist: Each time the dashboard loads or refreshes, Grafana regenerates repeated panels" ([panel options](https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/configure-panel-options.md)). A variable with no values draws one placeholder, so that an error has somewhere to show ([DashboardGridItem.tsx](https://github.com/grafana/grafana/blob/135da22061b1e665b8e7871186b179b2923ca87d/public/app/features/dashboard-scene/scene/layout-default/DashboardGridItem.tsx)).

### Scenes

Grafana replaced its whole dashboard engine between January 2023 and 11.3 in October 2024, and panels didn't change: "the dashboard JSON remains our source of truth, and the only difference is the mechanism used to render the dashboard", and "We could reuse all our existing visualizations without having to rewrite anything" ([blog](https://grafana.com/blog/grafana-dashboards-are-now-powered-by-scenes-big-changes-same-ui/)).

### Mobile and other surfaces

- **Grafana has a mobile app that shows dashboards,** in public preview, for Grafana Cloud. "The dashboard opens as it appears in Grafana, without the surrounding navigation" ([dashboards on mobile](https://grafana.com/docs/grafana-cloud/platform/mobile-app/dashboards.md)). **Inference:** that wording and its troubleshooting page's "embedded session" describe a web view. Grafana doesn't say so.
- **Phones become view-only.** Edit mode on phones ends in 13.4: "Keeping a phone-sized editing experience up to date with every new dashboard feature has meant that editing on a phone increasingly lags behind" ([notice](https://grafana.com/whats-next/2026-11-05-dashboard-edit-mode-is-going-away-on-mobile-phones/)).
- **A panel reaches other surfaces as a picture** from a headless browser, in a separate service for which 16 GiB of memory is recommended ([image rendering](https://grafana.com/docs/grafana/latest/setup-grafana/image-rendering.md)).
- **No home-screen widget was found** in the app's documentation.

### What went well and badly

- **Bugs in panels are security holes, because panels share the page.** Grafana's own [XY chart](https://grafana.com/security/security-advisories/cve-2025-2703/) and [text panel](https://grafana.com/security/security-advisories/cve-2023-22462/) each allowed stored script.
- **Many panels are slow, repeated ones above all.** On a dashboard with hundreds, a maintainer wrote in 2021: "our suggestion would be to split your dashboard into few smaller ones" ([issue 34843](https://github.com/grafana/grafana/issues/34843)).
- **Inference:** what lasted through AngularJS, React, Scenes and the new schema is the part that is data: one shared field-config vocabulary, JSON as the source of truth, and option forms the host draws.

## 4. openHAB

Included because it runs both models side by side: sitemaps, a closed declarative format drawn natively by many clients, and Main UI widgets, a declarative format that only a browser can draw.

### Sitemaps

```java
Text item=LR_Temperature label="Livingroom [%.1f °C]"
Text item=Temperature valuecolor=[>=25="orange", >=15="green", <15="blue"]
Switch item=LawnSprinkler visibility=[Day_Time=="Morning" AND Temperature>19]
Setpoint item=KI_Temperature label="Kitchen [%.1f °C]" minValue=4.5 maxValue=30 step=0.5
```

- **A sitemap is pages of "simple controls from a well-defined, limited set"** ([UI overview](https://github.com/openhab/openhab-docs/blob/main/src/ui/index.md)): Text, Switch, Slider, Setpoint, Selection, Chart, Image, Buttongrid, Input and a dozen more ([sitemaps](https://github.com/openhab/openhab-docs/blob/main/src/ui/sitemaps.md)). `Default` picks the control from the Item's type.
- **Metadata comes from the Item:** label, icon, the pattern its state is formatted with, unit, and least, greatest and step ([StateDescriptionFragment.java](https://github.com/openhab/openhab-core/blob/main/bundles/org.openhab.core/src/main/java/org/openhab/core/types/StateDescriptionFragment.java)). A sitemap element can override them. The display unit is apart from the stored one: "The state description is used for display purposes only" ([units](https://github.com/openhab/openhab-docs/blob/main/src/concepts/units-of-measurement.md)).
- **Conditions are lists of comparisons, with no arithmetic.** Visibility and the colors of label, value and icon each take rules over any Item: "the first matching expression determines the color."
- **The server evaluates the rules, and clients draw the result.** The widget JSON a client gets has the label, colors and visibility already worked out, and hidden widgets are left out of it ([SitemapResource.java](https://github.com/openhab/openhab-core/blob/main/bundles/org.openhab.core.io.rest.sitemap/src/main/java/org/openhab/core/io/rest/sitemap/internal/SitemapResource.java)). Clients subscribe to changes over server-sent events. No client needs an expression evaluator.
- **Colors are shared names.** "The color names above are agreed on between all openHAB UIs", and "on a dark theme `black` may be displayed as white." A hex value is allowed, though "a UI may only accept internally defined colors".
- **A button can be held.** A mapping can be a `press:release` pair, and `confirmCmd` asks before a command is sent.
- **Seven kinds of client draw sitemaps.** They are "supported through the Basic UI web user interface and natively on Android, iOS, Sailfish OS, Wear OS, watchOS and Garmin" ([5.3 release](https://github.com/openhab/openhab-website/blob/main/blog/2026-12-22-openhab-5-3-release.md)). The iOS renderer is [SwiftUI](https://github.com/openhab/openhab-ios/blob/develop/openHAB/UI/SwiftUI/SitemapPageView.swift). CarPlay, Android Auto and Android TV draw sitemaps in the app releases announced with 5.3, of which the Android one is a beta. Main UI, openHAB's main web interface, doesn't draw them.
- **An unknown element is a plain row.** The [Android app](https://github.com/openhab/openhab-android/blob/main/core/src/main/java/org/openhab/habdroid/model/Widget.kt) and the [iOS app](https://github.com/openhab/openhab-ios/blob/develop/OpenHABCore/Sources/OpenHABCore/Model/OpenHABWidget.swift) both parse a type they don't know to `Unknown` and draw a generic item.
- **Clients lag the server, by design and by months.** When Buttongrid was added, the Android maintainer wrote "I'd release the parts that are done with 4.1, but mention in the release notes, that it's unsupported by clients. Android and iOS have a different release schedule" ([issue 3494](https://github.com/openhab/openhab-android/issues/3494#issuecomment-1830068321)). Input reached iOS [about 16 months](https://github.com/openhab/openhab-ios/issues/726) after it was asked for. `confirmCmd` shipped in 5.3 with "Only Sailfish OS and Garmin support this functionality right now".
- **Native clients hold the protocol still.** In a discussion of reworking sitemaps: "the phone apps natively render sitemaps, so any changes to the APIs for sitemaps may have impacts on those repos" ([core issue 5007](https://github.com/openhab/openhab-core/issues/5007#issuecomment-3376343121)).
- **Sitemaps are kept, and still gain features.** A maintainer on why they stay apart from Main UI's components, in the same discussion: "Sitemaps are declarative and have a set of widgets, UI components are highly customizable and their definition directly affects rendering. Sitemap widgets don't tell the client how to render them."
- **Declarative isn't safe by default.** The 5.3 release fixes script injection through Item labels shown in sitemaps ([release notes](https://github.com/openhab/openhab-distro/releases/tag/5.3.0)).

### Main UI widgets

- **A widget is a tree of components with declared parameters,** and its rendering chain is "YAML → Vue (Framework7) → HTML". "The `component` property can also be set to any recognized HTML tag" ([personal widgets](https://github.com/openhab/openhab-docs/blob/main/src/ui/personal-widgets.md)).
- **Both phone apps show Main UI in a web view** ([Android](https://github.com/openhab/openhab-android/blob/main/mobile/src/main/java/org/openhab/habdroid/ui/activity/MainUiWebViewFragment.kt)).
- **A framework upgrade broke widgets.** openHAB 5.1 moved from Vue 2 to Vue 3 and from Framework7 5 to 7. A maintainer, about one that stopped working: "when using something in a way it was not intended to be used, expect it to break at some point. Upgrading Framework7 from v5 to v7 likely was that point" ([forum](https://community.openhab.org/t/openhab-5-1-release-discussion/167620/443)).

### Home-screen widgets

Both apps have them, and they bind to Items directly. The iOS ones are configured by an App Intent that picks a home and one, two or four Items ([SensorLargeConfigurationAppIntent.swift](https://github.com/openhab/openhab-ios/blob/develop/openHABWidget/SensorLargeConfigurationAppIntent.swift)). Neither sitemaps nor Main UI widgets feed them.

## 5. Datadog

Included because it is the one platform found that draws the same dashboard widget definitions natively on a phone, in its app and on the home screen.

- **A dashboard is JSON:** `widgets[]`, each a `definition` and a `layout`. The widget types are a closed list of 44 in Datadog's [OpenAPI file](https://github.com/DataDog/datadog-api-client-python/blob/master/.generator/schemas/v1/openapi.yaml). **Inference:** a third party can't add a type.
- **The ways out are web pages.** The [`iframe` widget](https://docs.datadoghq.com/dashboards/widgets/iframe.md) embeds any page, and [embedded apps](https://docs.datadoghq.com/actions/app_builder/embedded_apps.md) are apps built with Datadog's own tools. An earlier way for third parties to add widgets, UI Extensions, was "discontinued on March 31, 2025" ([DataDog/apps](https://github.com/DataDog/apps)).
- **A unit comes from the metric's metadata, and a widget can override it** ([units](https://docs.datadoghq.com/metrics/units.md), [override](https://docs.datadoghq.com/dashboards/guide/unit-override.md)). With a custom unit the value no longer rescales: "Autoscaling is not available for custom units as the unit family is not recognized."
- **Conditional formats compare the raw value, not the one shown.** "If the metric base unit is in nanoseconds, but the Query Value autoformats to seconds, your conditional rules should be based on nanoseconds" ([query value](https://docs.datadoghq.com/dashboards/widgets/query_value.md)).
- **One widget can repeat for each value of a tag,** with a limit and a sort order, as a [split graph](https://docs.datadoghq.com/dashboards/widgets/split_graph.md).
- **On iOS the widgets are drawn natively from the same definitions,** by a Swift and SwiftUI library: "These features enable the rendering of different graph configurations defined by users (e.g, a dashboard widget configuration) dynamically from a server response" ([engineering post](https://www.datadoghq.com/blog/engineering/how-we-brought-datadog-data-visualization-to-ios-performance.md)).
- **Formatting is worked out once, on a server.** "These raw query responses are pre-processed by an internal service shared with the web platform to ensure uniform configuration (including formatting, scale, color palettes, etc.) across devices."
- **A home-screen widget shows one widget from a dashboard.** The person picks a dashboard, then one of its widgets, then a period, and "Widgets refresh every 30 minutes" ([mobile widgets](https://docs.datadoghq.com/mobile/widgets.md)).
- **The phone app is behind the web.** "Not all widget types are available, which means they do not display data on the mobile app", and dashboards can't be edited there ([mobile](https://docs.datadoghq.com/mobile.md)).

## 6. Node-RED Dashboard, ThingsBoard and Kibana

Included as three more code-widget systems, each of which records what a change of framework did to third-party widgets.

### Node-RED Dashboard

- **Dashboard 1 was deprecated on 2024-06-27,** as "based on Angular v1 - that has not been maintained for a long time" ([announcement](https://discourse.nodered.org/t/89006)).
- **Nothing carries over.** "re-building Dashboards... is (currently) a manual process", and "Any addons that were built for Node-RED Dashboard (e.g. `ui-svg`, `ui-worldmap`) are not supported in FlowFuse Dashboard" ([migration](https://github.com/FlowFuse/node-red-dashboard/blob/main/docs/en/user/migration.md)).
- **A Dashboard 2 widget is a Node-RED node and a Vue component** built to one file and loaded when the page runs. Its package names the bundle and the lowest Dashboard version it supports ([third-party widgets](https://github.com/FlowFuse/node-red-dashboard/blob/main/docs/en/contributing/widgets/third-party.md)). Its settings form is HTML written by hand.
- **Mobile is the web page** installed as a [progressive web app](https://github.com/FlowFuse/node-red-dashboard/blob/main/docs/en/user/pwa.md).

### ThingsBoard

- **A widget is an HTML template, CSS and JavaScript** with a settings form, and the host's own frameworks are open to it ([widget development](https://thingsboard.io/docs/user-guide/contribution/widgets-development/)).
- **The settings format was replaced.** Version 4.0 "Implemented dynamic forms to remove JSON schema forms" ([4.0 release](https://thingsboard.io/docs/releases/releases-table/v4-0-x/)). A form is a list of typed fields, and old schemas are converted.
- **Built-in widgets no longer use the public system.** One is a single line of template naming an Angular component, with settings in another component ([value_card.json](https://github.com/thingsboard/thingsboard/blob/master/application/src/main/data/json/system/widget_types/value_card.json)).
- **A data key carries label, color, units, decimals and a JavaScript function** that changes each value before it is shown, in the client only ([widgets](https://thingsboard.io/docs/user-guide/widgets/)).
- **Layout has breakpoints, and per-widget fields for phones:** `mobileOrder`, `mobileHeight` and `mobileHide` ([layouts](https://thingsboard.io/docs/user-guide/layouts/)).
- **The mobile app is a web view.** "The mobile app opens the dashboard in a WebView" ([mobile](https://thingsboard.io/docs/mobile/getting-started/)). Its source works around built-in widgets that froze Android web views: "TB widgets that shrink text in an unbounded loop (LED indicator, knob, round switch) never exit and freeze the page" ([dashboard_widget.dart](https://github.com/thingsboard/flutter_thingsboard_app/blob/master/lib/modules/dashboard/presentation/widgets/dashboard_widget.dart)).
- **Framework changes break custom code.** The 4.0 notes say "Custom UI components or extensions relying on flex-layout will break."

### Kibana

- **A panel is a React component.** "Kibana is a React application, and the minimum unit of sharing is the React component" ([embeddable](https://github.com/elastic/kibana/blob/main/src/platform/plugins/shared/embeddable/README.md)).
- **A plugin must match the host's version exactly.** "We cannot provide backwards compatibility for plugins due to the high rate of change. Kibana enforces that the installed plugins match the version of Kibana" ([plugins](https://www.elastic.co/docs/reference/kibana/kibana-plugins)).
- **The declarative way to a custom chart is a [Vega specification](https://www.elastic.co/docs/explore-analyze/visualize/custom-visualizations-with-vega),** which needs no plugin.
- **No mobile app is planned.** A reply on the request: "I don't think we have any plans for it at this time and today rely on our mobile responsiveness to be serviceable enough" ([issue 213273](https://github.com/elastic/kibana/issues/213273)).

## 7. Phone and watch systems

Included because they are the hosts a home-screen widget has to satisfy. [Widget formats](widget-formats.md#3-phone-and-watch-operating-systems) has the basics. These are the mechanics that bear on a definition drawn there.

- **WidgetKit archives views, and runs nothing while a widget shows.** "the system can't run your code or update data bindings at the time it renders your widget" ([interactivity](https://developer.apple.com/documentation/widgetkit/adding-interactivity-to-widgets-and-live-activities)).
- **The only values that change by themselves are derived from time:** dates, timers and timed progress ([dynamic dates](https://developer.apple.com/documentation/widgetkit/displaying-dynamic-dates)).
- **The allowed views are a published list,** and "WidgetKit ignores other views when it renders the widget's content" ([extension](https://developer.apple.com/documentation/widgetkit/creating-a-widget-extension)).
- **An app's kinds of widget are fixed when it is built.** "it's not possible to dynamically publish or dynamically retract the availability of a widget once your app is installed" ([WWDC 2021](https://developer.apple.com/videos/play/wwdc2021/10048/)).
- **Color is taken away in some places.** In the accented mode a view is recolored by its opacity: "It ignores the view's color" ([widgetAccentable](<https://developer.apple.com/documentation/swiftui/view/widgetaccentable(_:)>)). The lock screen is one desaturated color, and a tinted or clear home screen replaces the background.
- **A gauge has no zones.** SwiftUI's [`Gauge`](https://developer.apple.com/documentation/swiftui/gauge) takes a tint or a gradient.
- **Reloads are budgeted:** "a daily budget typically includes from 40 to 70 refreshes". One exemption is an app with "an active audio or navigation session" ([keeping a widget up to date](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date)).
- **Apple's guidance on old data uses a tide as its example.** "If people are likely to check your widget more frequently than you can update it, consider displaying text that describes when the data was last updated", and tide information "is useful if it updates on an hourly basis even though conditions change constantly" ([widgets guidance](https://developer.apple.com/design/human-interface-guidelines/widgets)).
- **One small widget also serves CarPlay and StandBy,** and a rectangular accessory serves the lock screen and the watch ([WidgetKit strategy](https://developer.apple.com/documentation/widgetkit/developing-a-widgetkit-strategy)).
- **Android's `RemoteViews` is "A class that describes a view hierarchy that can be displayed in another process",** from a closed list of view classes ([reference](https://developer.android.com/reference/android/widget/RemoteViews)). Glance "is restricted by the limitations of AppWidgets and RemoteViews" ([Glance](https://developer.android.com/develop/ui/compose/glance/build-ui)).
- **Remote Compose is alpha,** at [1.0.0-alpha26](https://developer.android.com/jetpack/androidx/releases/compose-remote), and Wear's new widgets are [built on it](https://developer.android.com/training/wearables/widgets). Its player stops at an operation it doesn't know: `throw new RuntimeException("Unknown operation encountered " + opId)` ([RemoteComposeBuffer.java](https://github.com/androidx/androidx/blob/androidx-main/compose/remote/remote-core/src/main/java/androidx/compose/remote/core/RemoteComposeBuffer.java)).
- **Wear Tiles degrade without failing.** The app can't control the renderer's version, and "calling a method that requires a higher renderer version than is available on the device won't cause your app to crash, it could lead to content not being displayed or the feature being ignored" ([versioning](https://developer.android.com/training/wearables/tiles/versioning)). Some builders take a fallback written beside the newer feature.

## 8. Formats drawn natively by several clients

Included for one question: what happens when a definition is newer than the client drawing it.

| Format | When the client doesn't know something | Who owns styling |
| --- | --- | --- |
| [Adaptive Cards](https://learn.microsoft.com/en-us/adaptive-cards/rendering-cards/implement-a-renderer) | A newer card shows its `fallbackText`. An unknown element is ignored, or replaced by its own `fallback`. `requires` names the features an element needs | The host, through [HostConfig](https://learn.microsoft.com/en-us/adaptive-cards/rendering-cards/host-config) |
| [DivKit](https://github.com/divkit/divkit) | The root has no version. On iOS an unknown child [disappears silently](https://github.com/divkit/divkit/blob/main/client/ios/DivKit/generated_sources/DivContainer.swift) | The payload, which carries palettes |
| [A2UI](https://github.com/google/A2UI/blob/main/specification/v1_0/docs/a2ui_protocol.md) | The client lists the catalogs it supports, and the sender picks one or sends no UI | The host. Version 1.0 "Removes rigid theme properties" |
| [Wear Tiles](https://developer.android.com/training/wearables/tiles/versioning) | The app reads the renderer's version. A newer feature is dropped, or its fallback is used | The app, from the system's components |
| [Android for Cars](https://developer.android.com/reference/androidx/car/app/CarContext) | Host and app agree an API level when they connect, and an incompatible host disconnects | The host |
| openHAB sitemaps | A generic row | The client, from shared color names |

- **Adaptive Cards puts the fallback beside the element.**

  ```json
  {
    "type": "Graph",
    "someProperty": "foo",
    "fallback": { "type": "TextBlock", "text": "No graph support. Guess we'll just use this textblock instead." }
  }
  ```

- **Its hosts still lag.** Teams warns that "Cards that use schema versions later than 1.6 might not render correctly or might have limited or inconsistent functionality on mobile devices" ([cards reference](https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/cards/cards-reference)).
- **Lyft split generic components from semantic ones.** "Declarative Components are powerful but come with a lot of limitations. It's hard to model complex animations and view hierarchies from the server." For a semantic one, "The server says to render component X but doesn't define what it looks like or how it acts." It also needed "Capabilities", a record of "which components are supported in which client versions" ([Lyft engineering](https://eng.lyft.com/the-journey-to-server-driven-ui-at-lyft-bikes-and-scooters-c19264a0378e)).
- **Airbnb sends sections "already translated, localized, and formatted",** so a client binds no data ([Airbnb engineering](https://medium.com/airbnb-engineering/a-deep-dive-into-airbnbs-server-driven-ui-system-842244c5f5)).
- **A2UI changed its binding syntax in a breaking way.** Plain objects with a `path` key collided with real data, so 1.0 reserves an `@` prefix ([evolution guide](https://github.com/google/A2UI/blob/main/specification/v1_0/docs/evolution_guide.md)).
- **Android for Cars lets an app ask the host for its limits,** such as how long a list may be, when it runs ([ConstraintManager](https://developer.android.com/reference/androidx/car/app/constraints/ConstraintManager)).
- **Garmin's simple data field is the plainest instrument contract:** a label and one value. "In exchange for the flexibility offered in a DataField, all field layout is handled automatically in a SimpleDataField" ([Connect IQ](https://developer.garmin.com/connect-iq/api-docs/Toybox/WatchUi/SimpleDataField.html)).

## 9. Marine and boat power

Included because these are the screens a Signal K boat already has, and the projects a shared format would be shared with.

### Victron VRM

- **A custom widget is data:** a name, an axis mode and up to six parameters drawn on one graph. "You can add a maximum of 6 parameters per custom widget" ([VRM manual](https://www.victronenergy.com/media/pg/VRM_Portal_manual/en/advanced-dashboard---analyse-the-data-of-an-installation.html)). No way for a third party to add a kind of widget is described.
- **The phone widgets are apart from the portal's.** "the VRM app widgets are not the same as those from the VRM Portal. They are phone widgets and not customisable" ([VRM app](https://www.victronenergy.com/media/pg/VRM_Portal_manual/en/vrm-app-for-mobile.html)). The only setting is which installation one shows. On Android "it will be updated every 30 minutes or so" ([FAQ](https://www.victronenergy.com/media/pg/VRM_app_Widgets/en/faq.html)). Some control equipment, such as starting a generator.

### Victron gui-v2

- **The main pages build themselves from the devices present.** Brief has up to four center gauges, each a saved choice from what the boat has, and a chosen device that is missing stays listed as not connected ([PageSettingsDisplayBrief.qml](https://github.com/victronenergy/gui-v2/blob/main/pages/settings/PageSettingsDisplayBrief.qml)). Levels makes a panel for each tank ([TanksTab.qml](https://github.com/victronenergy/gui-v2/blob/main/pages/TanksTab.qml)).
- **A plugin is QML code against a facade,** `Victron.GuiPlugins`, and not the GUI's own types, which "change without notice". It can add settings pages, device pages, navigation pages, and cards in the Controls and Switches panes. It can't add to Brief, Overview or Levels ([gui-plugins.md](https://github.com/victronenergy/gui-v2/blob/main/.github/gui-plugins.md)).
- **The facade is host-drawn parts:** list items for a switch, slider, quantity and temperature, a card, a palette, and a data item that names a service and path and "builds the full `uid` for the connection in use: D-Bus on the device, MQTT in the remote console".
- **The host sizes a card.** "The pane shows the card after its own cards, and sets the card's size to match them."
- **The facade has its own version, and the compiler works out the lowest one a plugin needs.** "If the GUI's `Victron.GuiPlugins` has a different major version, or an older minor version... the GUI ignores the plugin's pages and logs why". A test stops contributors from changing the recorded API by accident.
- **Units the person chooses are left to the host.** The plugin's unit list leaves out temperature, volume, speed and distance "because the user picks which of those the GUI shows".
- **The same program runs in a browser,** compiled to WebAssembly, and plugins [load there too](https://github.com/victronenergy/gui-v2/blob/main/src/guiplugins.cpp). **Inference:** gui-v2 reaches every screen by shipping one renderer everywhere, which a project with three native codebases can't copy.
- **File-patching mods didn't survive.** The author of GuiMods, on the first GUI's replacement: "I must abandon the bulk of GuiMods as it's totally incompatible with gui-v2" ([GuiMods issue 282](https://github.com/kwindrem/GuiMods/issues/282#issuecomment-2450342653)).

### Signal K apps

- **Plotter Extensions is at API version 1 and marked draft.** A widget is `{id, title, type: "iframe", url, size, …}`. Its rules for versions are written down: "Hosts must not offer manifests targeting a newer version", "Hosts must ignore unknown sections and fields", and an extension that requires a capability the host lacks isn't offered. Its frame is not a security boundary: "its value is lifecycle isolation, CSS/DOM separation and crash containment" ([specification](https://github.com/SignalK/freeboard-sk/blob/master/docs/api/plotter-extensions-api.md)). [Winga](https://github.com/daniel-freiermuth/winga-chart-plotter) is a second host. The specification already has one host-drawn declarative contribution: a map overlay is a MapLibre style that the host reads and draws.
- **Skip's proposal is code for a web host.** [Issue 744](https://github.com/halos-org/skip/issues/744) has a plugin ship a custom element that the host hands `config`, `theme` and `api`. It names "sandboxing untrusted code" as a non-goal. The maintainer asked that its color names not be frozen yet: "the `--skip-*` colour variables will be redesigned before they become a published, versioned surface". No implementation was found.
- **KIP 5 declares each widget's paths and options as data,** and builds the options dialog from them. On its `modern-ui` branch a widget has `PATHS` and `OPTIONS` ([widget-numeric.config.ts](https://github.com/SK-Addons/Kip/blob/modern-ui/src/app/widgets/numeric/widget-numeric.config.ts), [pull request 1372](https://github.com/SK-Addons/Kip/pull/1372)). Saved configs keep only the person's choices. Widgets are still compiled in, with no way to add one to a running KIP. The work is tracked in KIP's issues [1269](https://github.com/SK-Addons/Kip/issues/1269) and [1357](https://github.com/SK-Addons/Kip/issues/1357).

  ```ts
  export const OPTIONS: WidgetOptions<NumericConfig> = [
    { ...DECIMAL_PLACES, wide: true },
    { kind: 'toggle', key: 'showMin', label: 'Show Min recorded value' },
    { kind: 'number', key: 'yScaleMin', label: 'Suggested Scale Start', required: true },
  ];
  ```

- **WilhelmSK is a native app with layouts people design and share,** gauges that use Signal K's zones, and widgets for the home screen, lock screen and StandBy ([App Store](https://apps.apple.com/us/app/wilhelmsk/id1150499484)). A third party adds a gauge by [writing Swift](https://github.com/sbender9/WilhelmSKLibrary).
- **Instrumentpanel needs no setup.** It makes a widget for each path it sees, picking the kind by matching the path, and fills in units, names, zones and scale from metadata ([instrumentpanel.js](https://github.com/SignalK/instrumentpanel/blob/master/lib/ui/instrumentpanel.js)).
- **espOS HMI Designer has one JSON layout drawn by two renderers:** the device's firmware, and the same code compiled to WebAssembly for the preview. The device reports the widgets it supports. Its README records the cost of two renderers falling out of step: a binding that the preview accepts is refused when sent to the device "until the firmware supports it" ([repository](https://github.com/signalk-espOS/signalk-espos-hmi-designer)).

### Chartplotters and digital switching

- **An instrument page is a template of cells, and a data item for each.** Raymarine's templates are "predefined, empty data cells into which you can add data items" ([LightHouse 5](https://docs.raymarine.com/81432/en-US/latest/TemplatePages-5832E9B2.html)). Garmin's manual has "Hold a data field to select new data", and units are one system setting ([GPSMAP manual](https://www8.garmin.com/manuals/webhelp/GUID-413FE004-9D7D-474E-8423-3B787BC4A5BF/EN-US/GPSMAP_Touch_x2Plus_x3_OM_EN-US.pdf)).
- **Third parties get a web page.** A Raymarine partner's "HTML user interface can be accessed from the chartplotter" ([partner integration](https://docs.raymarine.com/81432/en-US/latest/PartnerIntegration-FE38E41A.html)).
- **Those browsers are old and small.** A Victron developer, from Garmin's specification: "Flexbox `gap` is not supported by Garmin's renderer", and "We are expected to support the browser versions on all current MFDs and ideally the end-of-life ones too" ([venus-html5-app issue 579](https://github.com/victronenergy/venus-html5-app/issues/579)).
- **CZone is a declarative format that several makers draw natively.** An installer's file lists circuits and modes. A Raymarine display makes its switch pages from it: "The buttons will be created in the circuit ID order from the configuration file" ([Raymarine](https://docs.raymarine.com/81406/en-US/latest/CZonePlugAndPlay-E1ED8485.html)). Furuno presets its pages the same way. The alternative, EmpirBus, has an installer "create and customize the HTML graphics files" for a web display unit ([Garmin](https://static.garmin.com/pumac/wdu_v2_install_en-us.pdf)).

## 10. Comparison

| Platform | A widget is | Third parties add | Sandbox | Unit, range and thresholds live | Settings | Native clients | Home-screen widget |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Home Assistant, built-in | Data | No | Not needed | Unit and precision on the entity. Range and thresholds in the card | A schema of selectors, or an editor element | iOS, TV, watch and car, in testing | Configured separately |
| Home Assistant, custom | Code | JavaScript from the Marketplace | None | The card decides | A schema, or its own element | None | No |
| Grafana | Code, saved as JSON | Signed plugins | Being removed | The data source or the panel, with override rules | A builder the host draws | A web view, by inference | None found |
| openHAB sitemaps | Data | No new elements | Not needed | On the Item, with overrides | A text file or an editor | Android, iOS, watches, cars and more | Configured separately |
| openHAB Main UI | Data in web terms | YAML from a forum | None | On the Item, and in expressions | From declared parameters | A web view | No |
| Datadog | Data | Only as a frame or an app | A frame | Unit on the metric. Formats in the widget | Built in | iOS, drawn natively | One widget of a dashboard |
| Node-RED Dashboard 2 | Code | npm packages | None | In the flow | HTML by hand | A web app | No |
| ThingsBoard | Code | Widget bundles | None | On the data key | A list of typed fields | A web view | No |
| Kibana | Code | Plugins matching the exact version | None | In the panel | Its own | None | No |
| Victron gui-v2 | Code against a facade | Compiled QML plugins | None described | The host's units. The plugin names a unit | Host-drawn list items | The same program everywhere | No |
| Victron VRM | Fixed, plus graphs as data | No | Not needed | The server formats | Pick parameters | Fixed native widgets | Fixed, by installation |
| Plotter Extensions | A page in a frame | npm packages | A frame, not a boundary | The extension decides | A frame | A web view only | No |
| WidgetKit and Glance | Views from a closed list | Only the app | Not needed | The app | Declared parameters | The system | Yes |

## 11. What this means for signalk-ui

All of this section is inference.

### Which approaches support widgets a native app can draw

- **Only definitions from a closed list reached more than one kind of client:** Home Assistant's built-in cards, openHAB sitemaps, Datadog's widgets and CZone's switch pages. In each, third parties can't add a new kind of widget. They compose the kinds there are, or bind them to their own data.
- **Third-party code is drawn natively only where it is written for one host.** gui-v2's plugins are QML and run everywhere because the host is one Qt program everywhere. A WilhelmSK gauge is Swift, for that app alone. Neither could be drawn by a second host in another toolkit. Home Assistant's native renderer, which is a second host, leaves custom cards out on every surface.
- **The format in [widgets.md](../../specs/widgets.md) is on the side that has worked.** Its nearest relatives are openHAB sitemaps for the closed list and metadata from the item, Datadog for one definition on web, phone and home screen, and Garmin's simple data field for a host that owns layout.

### What the declarative platforms accepted

- **Native clients lag.** openHAB ships elements that its apps can't draw for months, and Datadog's phone app leaves some widget types blank. What a client does with a field it doesn't know matters more than how fast it catches up. Adaptive Cards and Wear Tiles let the author write the fallback, openHAB draws a plain row, and Remote Compose stops.
- **A way out, which is a web page every time.** Datadog has `iframe` and embedded apps, openHAB sitemaps have Webview, and Home Assistant has an iframe card. None of those reaches a home screen.
- **The vocabulary is never enough for someone.** openHAB opened Main UI to all of the web's components and lost native rendering for it. Lyft kept generic components and added semantic ones that the client owns.
- **What isn't data gets written once for each client.** Home Assistant's formatting, default sizes, theme and generated dashboards each needed a Swift version. Datadog and openHAB avoided part of that by working formatting, colors and visibility out on the server.
- **Less say for authors over how a widget looks.** Garmin states the exchange outright, and Adaptive Cards makes it its selling point: "you own the style of the rendered card".

### Where this bears on open decisions

These name the decisions in [widgets.md](../../specs/widgets.md#open-decisions) and [home.md](../../specs/home.md#open-decisions) that the findings touch. They don't settle any.

| Decision | What was found |
| --- | --- |
| Whether a plugin may answer with a drawing, or only with a series | Nothing read here has a server-drawn SVG reaching a native client. Datadog and VRM send data with formatting worked out, and the client draws. ThingsBoard's SCADA symbols are SVG driven by script. A drawing is also where color follows the author: Grafana's hex colors don't follow the theme, and WidgetKit's accented mode discards a view's color altogether |
| Whether fields alone look good enough | Garmin's simple data field, openHAB sitemaps and chartplotter data cells are all "a label and a value, laid out by the host", and are in wide use. Lyft's split suggests the answer to "not enough" is a new semantic field kind, which is what the spec's closed list already says |
| Where a plugin declares its widgets | Every platform uses a manifest the host reads without running the plugin: Grafana's `plugin.json`, Node-RED's `package.json` section, gui-v2's compiled manifest, and the Plotter Extensions resource. Plotter Extensions already has rules for versions, and a host-drawn declarative contribution in its map overlays |
| A shared format with Skip and KIP | KIP 5 declares paths and options as data, which is close to a field's `kind` and a settings schema. Skip's proposal is a custom element, which no native host could draw, and its color names aren't settled |
| Sharing a widget made by hand | openHAB shares widget YAML through a forum category and the add-on store. WilhelmSK shares layouts by file. Kibana and Grafana have library panels that change everywhere when edited, which is the opposite of the spec's copy that stops following its original |
| How equipment says that it stops when a held button's writes stop | Nothing was found. openHAB's `press:release` mapping is the same control, and its documentation as read doesn't say what happens when the release is lost. Signal K's [RFC 3456](https://github.com/SignalK/signalk-server/issues/3456) proposes that a reading can expire, which wouldn't stop equipment |
| Whether a plugin can ship a preset | Home Assistant's strategies are code that generates a dashboard, and each had to be ported to Swift by hand. A dashboard from a strategy with no port isn't drawn natively |
| A group that repeats a widget, under Later | Grafana and Datadog both repeat one saved widget per value when drawing, and Grafana records the costs: copies can't be edited or moved, and an empty list still draws a placeholder. gui-v2 keeps a chosen device that has gone missing in place, marked as not connected, which is the behavior the spec wants settled first |

Four more points bear on parts of the spec that aren't listed as open:

- **Precedence.** Grafana puts the data source above the panel's ordinary settings, and a person's choice then appears to do nothing. The spec's order, the person's choice and then metadata, avoids that.
- **Versions.** The spec has a host that is older say so and draw what it can. The platforms offer four more specific behaviors to choose among: a fallback the author writes, a plain row, leaving the field out, and refusing the whole definition.
- **Bindings.** Home Assistant's largest measured gain came from each card declaring what it reads. A field with a path gives the host that for nothing.
- **A phone's home screen.** The spec's plan of generic kinds that the person points at one of their widgets matches what Apple allows and what Datadog ships. Nobody read here shows a live instrument there. Each shows a value with its age.

### Still unknown

- Whether one definition format can serve live tiles and home-screen snapshots without a second way of configuring them. Datadog does it for charts of history. Nobody was found doing it for instruments.
- How much a closed list costs plugin authors in practice. Home Assistant's Marketplace and Grafana's catalog show that people want far more variety than any closed list has, and no platform was found that measured what its closed list turned away.
- Whether formatting belongs in each client or on the server for a boat. Signal K's server already holds unit preferences and conversion formulas, and both arrangements are in use elsewhere.
- How well Home Assistant's native renderer holds up. It is days old and for testers only, so its long-run cost of keeping pace with the frontend isn't known.

## 12. Not verified

- Nothing was run. Every claim about behavior comes from documentation or from reading source.
- That Grafana's mobile app shows dashboards in a web view. Its documentation points that way and never says it.
- Why Grafana dropped its frontend sandbox. The notice gives no reason.
- How many dashboards the removal of AngularJS from Grafana affected. No figure from Grafana was found.
- Whether Datadog's Android app draws widgets natively. Its engineering post covers iOS only. How its embedded apps are isolated, and whether they or `iframe` widgets appear on a phone, were also not found.
- How complete each natively drawn Home Assistant card is, and when the renderer reaches the App Store.
- A stated reason from Home Assistant for keeping templates out of most cards.
- What an openHAB client shows for an unknown element, beyond the code path read. The text of the 5.3 security advisories was not opened.
- How many openHAB marketplace widgets the 5.1 upgrade broke.
- Apple's reason for excluding code from widgets beyond battery and privacy, and a documented memory limit for a widget extension. The figure of 30 MB appears only in developers' forum posts.
- Google's reason for updating the Wear renderer apart from apps, and how a Remote Compose author learns which operations a host's player supports.
- How DivKit's Android client and A2UI handle an unknown component, and how Airbnb's clients handle an unknown section.
- A statement from Victron that third parties can't add VRM widgets, the response formats of VRM's widget endpoints, which appear only in posts by users, and any security stance for gui-v2 plugins. The installer that gui-v2's documentation links to returned 404.
- WilhelmSK's layout format. Its only description is third-party documentation, which says a layout is JSON with pages, a template name and a gauge for each slot.
- Current instrument guides from Navico's own site, which refused the request, and any public specification for HTML5 apps on a chartplotter.
- Whether CZone's file says anything about page layout. From the CZone, Raymarine and Furuno documents, the display decides.
