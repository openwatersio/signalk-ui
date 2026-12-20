# Comparable platforms

Research on platforms that solve a problem close to this project's: a web-first, later native, "operating system" UI with extension points, serving both the people who install and configure a system and the people who simply use it. Home Assistant is covered in depth. Homey, openHAB, Homebridge, Umbrel and CasaOS, Grafana, VS Code, Shopify admin, and Apple CarPlay and Android Car App Library templates are covered shorter, each for one lesson.

Researched 2026-12-20. Home Assistant (HA) moves fast: several facts below changed in 2026, and each one carries its release or date.

## How to read this document

Evidence is tagged where it matters.

- **Observed**: seen by me in a live public demo or a downloaded official image, with a screenshot in [screenshots/platforms/](screenshots/platforms/).
- **Documented**: stated on a primary source (official docs, source repository, vendor blog), linked inline.
- **Reported**: stated only by a secondary source, a forum, or a search-result summary, and not read on the primary page. Treated as weaker.
- **Inference**: my own conclusion from the evidence. Always labeled.

Section 7 lists what I could not verify. Section 8 is the screenshot credits table. Screenshots are 2026-12-20 captures unless stated.

## 1. Home Assistant

### 1.1 Information architecture

The public demo at https://demo.home-assistant.io is a mock backend with Settings enabled, so most of the admin area is observable. The demo has no areas defined, so the Areas page and the Area column render empty. Developer-tools states and the quick-search shortcut did not respond in the demo (pressing `c` did nothing), so those come from documentation.

Observed sidebar in the demo (collapsed to icons by default, expands with the hamburger, see [ha-demo-03-settings-landing.png](screenshots/platforms/ha-demo-03-settings-landing.png)): the default dashboard (named "Demo" here, "Overview" in a stock install), Map, Energy; then pinned at the bottom Settings, Notifications (with an unread badge) and the user profile. A stock install also shows Logbook, History, Media, To-do and Calendar panels, which the demo omits (Reported, not observed). The sidebar is per user: order and hidden items are a personal choice, saved to the account ([user configuration docs](https://www.home-assistant.io/docs/configuration/user-configuration/), [dashboards docs](https://www.home-assistant.io/dashboards/)).

```
Home Assistant (single-page app, hash/path routed panels)
  Sidebar (per-user order and visibility)
    Dashboards (default "Overview"/Home, plus any number of user-made dashboards)
    Map
    Energy
    (stock installs: Logbook, History, Media, To-do, Calendar, other panels contributed by integrations or custom panels)
    --- bottom ---
    Settings                       admin only
    Notifications                  drawer, badge
    Profile                        per-user: theme, language, sidebar order, security, tokens
  Settings (landing = card list with a subtitle on every row)           [observed 2026-12-20, ha-demo-03]
    Home Assistant Link            cloud account (remote access, voice)
    Devices & services             tabs: Integrations | Devices | Entities | Helpers        [ha-demo-10, ha-demo-24]
      Add integration (FAB), Add device (FAB on Devices tab)
    Automations & scenes           tabs: Automations | Scenes | Scripts (+ blueprints)       [ha-demo-11]
      Create automation (FAB); table groups by category, shows Last triggered and an on/off toggle
    Areas, labels & zones          tabs: Areas | Labels | Zones
    Apps                           formerly Add-ons; installed list with Running status; Install app   [ha-demo-13]
    Marketplace                    tabs: Discover | Browse | Installed (with update count); Add from link   [ha-demo-14]
    Connectivity                   Matter, Zigbee, Z-Wave, LoRaWAN, MQTT, Thread, Bluetooth, Serial, Modbus, Infrared, Radio frequency, Tags   [ha-demo-15]
    Voice assistants
    People                         tabs: People | Users                                       [ha-demo-16]
    System                                                                                     [ha-demo-17]
      Home information, Updates, Repairs, Logs, Backups, Entity ID format, Analytics, AI, Labs, Network, Storage, Hardware
      (power menu top right: restart, reboot)
    Tools                          tabs: YAML | States | Actions | Template | Events | Statistics | Assist   [ha-demo-18]
    About                          version, credits
  Dashboards (what crew and family see)
    Home dashboard                 default for new installs since 2026.2; auto-generated from areas and devices
    Views: Sections (default, grid with drag-and-drop), Masonry, Panel, Sidebar; badges at top; cards inside sections
    Edit mode (admin only): title, badges, sections, add-card buttons, undo/redo   [ha-demo-05]
```

Facts behind the tree:

- Add-ons were renamed Apps in release 2026.2 (2026-02-04) because "Add-ons" and "Integrations" sound alike to newcomers ([release notes](https://www.home-assistant.io/blog/2026/02/04/release-20262/)). Documented.
- The Marketplace is built in from 2026.11 (2026-11-04). It grew out of HACS, uses the same catalog and `hacs.json`, is visible to admins only, and migrates existing HACS installs automatically ([Marketplace docs](https://contributors.home-assistant.io/marketplace/), [Frenck's post](https://frenck.dev/hacs-is-now-the-home-assistant-marketplace/), [2026.11 release notes](https://www.home-assistant.io/blog/2026/11/04/release-202611/)). Documented. The Marketplace rows in the demo (Frigate, Mushroom and so on) are mock data.
- Developer tools used to be a top-level sidebar item; the demo shows them as "Tools" under Settings. A community thread complains about the move ([thread](https://community.home-assistant.io/t/put-developer-tools-back/984109)). Reported.
- The Home dashboard became the default for new installs in 2026.2: "The new Home Dashboard is now the official default for all new installations." Users who never customized the old view are offered the switch, and the previous layout remains as "Overview (legacy)" ([release notes](https://www.home-assistant.io/blog/2026/02/04/release-20262/)). Documented. The same release shows a "For you" card for newly discovered devices and a Devices section that collects unassigned devices and prompts to put them into rooms. A PCWorld write-up describes Favorites, Areas and Summaries sections, with each area opening its own page (Reported, [PCWorld](https://www.pcworld.com/article/3053761/home-assistants-default-dashboard-got-a-major-glow-up.html)). I did not see the Home dashboard itself: the demo uses a classic hand-built dashboard.
- Quick search replaced the quick bar in 2026.2. It opens with Ctrl/Cmd+K, filters by Navigate, Commands, Entities, Devices and Areas, and keeps single-key shortcuts (`e`, `d`, `c`, `a`) that open it with a filter preselected ([release notes](https://www.home-assistant.io/blog/2026/02/04/release-20262/)). Documented.
- Home Assistant OS "Supervisor" and "Core" updates appear as entities on the dashboard (the Updates section in [ha-demo-01-overview.png](screenshots/platforms/ha-demo-01-overview.png)). Observed. Updates are therefore both a Settings > System > Updates page and ordinary data.

### 1.2 The conceptual model and what it costs

The documented model: integrations connect software and hardware; devices are "a logical grouping for one or more entities"; entities are "the basic building blocks to hold data"; services hold entities that are not hardware (a weather forecast); areas group devices and entities by room; floors group areas; labels and helpers are separate; actions are what automations run ([concepts](https://www.home-assistant.io/getting-started/concepts-terminology/)). Entities are assigned to devices, devices to areas, and "devices & entities are not assigned to floors but to areas", so five nouns plus helpers and labels sit between a user and "turn on the lamp".

Observed cost in the demo: the Devices & services page has four tabs for the same data seen four ways (integrations, devices, entities, helpers), the devices table has an Area column that is empty until a person fills it, and the Automations table shows an Area column too ([ha-demo-24-devices.png](screenshots/platforms/ha-demo-24-devices.png), [ha-demo-11-automations.png](screenshots/platforms/ha-demo-11-automations.png)). The model is correct and powerful, and every consumer of it, including dashboards and automations, has to be told where things go.

Evidence that this is a cost for new users, not only an aesthetic complaint:

- The Home dashboard exists because default dashboards were hard: the team wants a default that is "more useful, user-friendly and relevant out of the box" ([dashboard chapter 1, 2024-03-04](https://www.home-assistant.io/blog/2024/03/04/dashboard-chapter-1/)), and says it looked at many shared dashboards and talked to users about how they organize devices before building it ([2025.9 notes](https://www.home-assistant.io/blog/2025/09/03/release-20259/)). Documented.
- The renaming of Add-ons to Apps was justified by newcomer confusion ([2026.2](https://www.home-assistant.io/blog/2026/02/04/release-20262/)). Documented.
- Press and community critiques repeatedly name entity vs device vs integration vs helper, YAML, and monthly breaking changes as the learning curve ([Layman's Smart Home](https://laymansmarthome.com/blog/hidden-costs-home-assistant-singapore), [Yahoo/How-To Geek](https://tech.yahoo.com/home/articles/4-uncomfortable-truths-home-assistant-120114057.html)). Reported.
- Release 2025.11 added a target picker that lets automations follow devices as they move between rooms, and controls over whether cards show entity name, device name or area (Reported through search summaries; I did not read the release post). The 2026.11 notes also change default entity naming to device name followed by entity name, which broke custom cards that relied on the old friendly name ([Mango Developer checklist](https://mangodeveloper.com/articles/home-assistant-2026-11-breaking-changes-entity-names-sun-offset-matter-climate-checklist)). Reported.

Inference: the model has a good core (a place hierarchy, a thing hierarchy, and plain data points) wrapped in too many user-visible nouns. A boat has a natural place hierarchy (zones and systems) and does not need "integration" or "helper" as everyday words.

### 1.3 Onboarding, discovery, updates, repairs, notifications

- **Onboarding**: create an owner account or restore a backup; enter home location and analytics choices; the final screen scans and shows "We found compatible devices!" with integrations already added and ones discovered on the network or USB, to finish later under Devices & services ([onboarding](https://www.home-assistant.io/getting-started/onboarding/)). Documented.
- **Discovery**: a config flow has reserved step names that the host calls when a device is found: `bluetooth`, `dhcp`, `homekit`, `mqtt`, `ssdp`, `usb`, `zeroconf`, `hassio`, `integration_discovery`, plus `user`, `reauth`, `reconfigure`, `import`. A discovery step must set a unique ID, abort if already configured (optionally updating the stored host), and ask the user to confirm: "It must never create an entry on its own" ([config flow docs](https://contributors.home-assistant.io/core/integrations/config-flow/)). Documented. Matchers are declared in the integration's `manifest.json`, so discovery works without loading the integration; the matcher syntax is on pages I did not read.
- **Updates**: core, OS, apps and device firmware share one Updates page and appear as `update` entities ([ha-demo-17-system.png](screenshots/platforms/ha-demo-17-system.png), [ha-demo-01-overview.png](screenshots/platforms/ha-demo-01-overview.png)). Marketplace shows "1 update" beside Installed and groups rows by Update available, Installed, New, Available ([ha-demo-14-marketplace.png](screenshots/platforms/ha-demo-14-marketplace.png)). In the Marketplace, install goes straight to setup with no restart, but updates still require one for now ([Frenck](https://frenck.dev/hacs-is-now-the-home-assistant-marketplace/)). Observed and Documented.
- **Repairs**: Settings > System > Repairs lists issues "that should be fixed"; the pending count shows next to Settings in the sidebar; each issue is either fixable in place or explains what to do ([repairs integration](https://www.home-assistant.io/integrations/repairs/)). Documented. The demo has none pending ([ha-demo-23-repairs.png](screenshots/platforms/ha-demo-23-repairs.png)). The integration-side API (`async_create_issue` with `severity`, `is_fixable`, `translation_key`, `learn_more_url`, and a `RepairsFlow` for guided fixes) is from my knowledge of Home Assistant Core; the developer page I tried returned 404, so treat the exact argument names as unverified.
- **Notifications**: a drawer from the sidebar bell holds persistent notifications with Dismiss ([ha-demo-21-notifications.png](screenshots/platforms/ha-demo-21-notifications.png)). Observed. Repairs (things you must fix) and notifications (things that happened) are separate lists.
- **Reauth**: a reserved `reauth` step is triggered by an integration when credentials stop working, so a broken credential becomes a guided flow, not a log line ([config flow docs](https://contributors.home-assistant.io/core/integrations/config-flow/)). Documented.

### 1.4 Admin and non-admin

- Administrators "can configure integrations, devices, and system settings, and manage other users"; non-administrators "can use Home Assistant and see their own dashboards, but cannot reach the configuration and system settings". The owner is always an administrator ([user configuration](https://www.home-assistant.io/docs/configuration/user-configuration/)). Documented.
- The Edit dashboard button is admin-only ([dashboards](https://www.home-assistant.io/dashboards/)). Documented. The Marketplace is admin-only ([Frenck](https://frenck.dev/hacs-is-now-the-home-assistant-marketplace/)). Documented.
- Release 2026.6 (2026-06-03) removed the per-user "Advanced mode" toggle that hid power-user features; the admin role is now the only gate, and the config-flow API flag `show_advanced_options` is deprecated and always true until removal in Core 2027.6 ([roadmap issue](https://github.com/OpenHomeFoundation/roadmap/issues/54), [developer blog 2026-05-26](https://contributors.home-assistant.io/blog/2026/05/26/advanced-mode-config-flow-deprecation/)). Documented. Inference: a third "advanced" tier between crew and admin was tried and removed.
- Per-user dashboards and a per-user sidebar let crew-facing accounts see a reduced interface. Kiosk or wall-tablet accounts are a common pattern, and the dashboards docs suggest "a focused dashboard for the kitchen tablet, a simple one for guests, and a detailed one for yourself" (Documented).
- Limits I could not find documented: per-resource permissions (can this user control this device). The Reported community position is that HA does not offer it.

### 1.5 Extension points, with API shapes

Contributor docs moved to https://contributors.home-assistant.io in 2026; older `developers.home-assistant.io` URLs redirect there.

| Extension | What it is | Registered by |
|---|---|---|
| Custom card | element on a dashboard | resource (JS module) + `customElements.define` |
| Card feature | control inside a tile card (slider, buttons) | `window.customCardFeatures.push` |
| Badge | chip at top of a view | resource |
| Strategy | code that generates a dashboard, view or section | element named `ll-strategy-dashboard-*` or `ll-strategy-view-*` |
| View layout | arranges the cards of a view | resource |
| Panel | full page with its own sidebar entry | `panel_custom` YAML or `async_register_panel` |
| Theme | CSS variable set | YAML under `frontend: themes:` |
| Integration | Python package with `manifest.json`, config flow, platforms | `custom_components/` or Marketplace |
| App (add-on) | container run by the Supervisor | repository |

Source for the table: [custom UI overview](https://contributors.home-assistant.io/frontend/custom-ui/). Documented.

**Custom card.** A custom element; the tag name becomes the card type (`custom:state-card-example`). Loaded as a JavaScript module resource, for example `/local/state-card-example.js`. Required `setConfig(config)` (throw an `Error` for invalid config and the host renders the error instead), a `hass` setter called with a new object on every state change, optional `getCardSize()` (masonry; 1 = 50 px) and `getGridOptions()` (sections view; defaults `columns: 12`, `rows: "auto"`, plus `min_columns`, `max_columns`, `min_rows`, `max_rows`). Optional `preview` flag in the card editor. The page warns that `ha-card` and other `ha-*` elements "are not a promised API", that helpers from `window.loadCardHelpers()` may be missing on older versions, and that lazy loading means waiting on `customElements.whenDefined` before reading another element ([card docs](https://contributors.home-assistant.io/frontend/custom-ui/card/)). Documented. Registration in the card picker through `window.customCards.push({type, name, description, preview})`, and the editor hooks `getConfigElement` and `getStubConfig`, are widely used but were not on the page I read (Reported/unverified from the primary page).

```js
class StateCardExample extends HTMLElement {
  setConfig(config) { if (!config.entity) throw new Error("You need to define an entity"); this._config = config; }
  set hass(hass) { this._hass = hass; /* update only what changed */ }
  getCardSize() { return 1; }
  getGridOptions() { return { columns: 6, rows: 1, min_rows: 1 }; }
}
customElements.define("state-card-example", StateCardExample);
```

**Card feature.** Element with `setConfig`, `hass` setter, a `context` setter (`entity_id` or `area_id` of the host card), static `getStubConfig(hass, context)`, optional `getConfigElement()` and `getConfigForm()`. Registered with `window.customCardFeatures.push({ type, name, isSupported: (hass, context) => boolean, configurable })`. `isSupported` decides whether the picker offers the feature for a given entity; the host exposes CSS variables `--feature-height` (42px), `--feature-border-radius` (12px), `--feature-button-spacing` (12px) ([card-feature docs](https://contributors.home-assistant.io/frontend/custom-ui/card-feature/)). Documented. This is the closest HA analog to a typed slot with a capability test.

**Strategy.** A custom element with `static async generate(config, hass)` returning plain dashboard or view config. Tag `ll-strategy-dashboard-<name>` or `ll-strategy-view-<name>`; `strategy: { type: custom:<name>, ...options }` in the dashboard config; `window.customStrategies.push({ type, strategyType: "dashboard", name })` to appear in the editor. A dashboard strategy can emit views that each carry a view strategy, so a view is generated only when opened ([strategy docs](https://contributors.home-assistant.io/frontend/custom-ui/strategy/)). Documented. This is how a UI can be generated from data and still be editable.

**Panel.** Registered in YAML:

```yaml
panel_custom:
  - name: example-panel          # element tag, required
    url_path: example
    sidebar_title: Example panel # omit and there is no sidebar entry
    sidebar_icon: mdi:server
    module_url: /local/example-panel.js
    config: { hello: world }
    require_admin: false
    embed_iframe: false          # true = render in an iframe isolated from the frontend
    trust_external_script: false
    handle_safe_area: false
```

The element receives properties `hass` (full state, re-set on every change), `narrow` (boolean), `route` (`prefix`, `path`) and `panel` (`panel.config` holds your `config`). Warnings on the page: the panel "must provide its own header and a way to open the sidebar on narrow screens", scripts from another host make users confirm "because they get full access to Home Assistant", and manually shared files "must be updated by hand" ([panel docs](https://contributors.home-assistant.io/frontend/custom-ui/panel/)). Documented.

**Themes.** YAML maps theme names to CSS custom properties (`primary-color`, `accent-color`, `state-{domain}-{device_class}-{state}-color`, `ha-panel-background`, and so on), optionally with `modes: { light, dark }`. "Other variables may change between releases, so they are not guaranteed." Chosen per user on the profile page, or system-wide through the `frontend.set_theme` action. `extra_module_url` loads additional JavaScript modules on every page load ([frontend integration](https://www.home-assistant.io/integrations/frontend/)). Documented.

**Config flow (schema-driven settings forms).** The integration declares `"config_flow": true` in `manifest.json` and implements methods `async_step_<id>(user_input=None)`. First call (no input) returns `async_show_form(step_id, data_schema, errors)`, the second validates and returns `async_create_entry(title, data)`, `async_abort`, or another step. `data_schema` is a schema object (the fetched page names the `probatio` validation library; older docs and most existing integrations use voluptuous) often combined with selectors; the frontend renders the form from that schema. Error and label text live in `strings.json` under `config.step`, `config.error`, `config.abort`. Unique IDs prevent duplicates (serial numbers and MACs; never IPs or user-editable names). Options flows and reconfigure/reauth steps handle later edits ([config flow docs](https://contributors.home-assistant.io/core/integrations/config-flow/)). Documented. This is the HA equivalent of Homebridge's `config.schema.json`: the plugin author describes fields, and the host owns the UI, validation display, translation and mobile behavior.

**Translations.** `src/translations/en.json` is the source for frontend strings, integrations keep strings in `strings.json` and translations flow from there ([architecture](https://contributors.home-assistant.io/frontend/architecture/)). Documented. Third-party card translations are not part of this system (Inference, no source found).

**Marketplace (HACS).** What you can publish: Python custom integrations, dashboard cards and plugins (JS: cards, card features, badges, strategies, view layouts), YAML themes, Jinja template macros; blueprints are imported by link. Each type except blueprints lives in a public GitHub repo with releases, described by `hacs.json`. "Works in HACS most likely works in the Marketplace" with stricter install-time checks. Users see a "not tested, audited, or supported by the Home Assistant project" warning and must tick "I understand the risks" ([Marketplace docs](https://contributors.home-assistant.io/marketplace/), [Frenck](https://frenck.dev/hacs-is-now-the-home-assistant-marketplace/)). Documented. Frenck's post describes no signing, review or sandbox; the warning says content runs with "full access to your home, your data and your system".

### 1.6 What isolates an extension, and what breaks on upgrades

Isolation: effectively none for custom cards, card features, strategies and themes. They are web components loaded into the same page, with the whole `hass` object and DOM access. A custom panel can ask for an iframe (`embed_iframe: true`) and for admin-only visibility (`require_admin`), the only isolation switches I found. Documented (panel docs above). Python integrations run in the Core process; apps (add-ons) run in containers ([architecture notes](https://contributors.home-assistant.io/frontend/architecture/)).

What breaks on upgrade (Reported unless linked to a repo issue):

- 2026.11 (frontend 20261028.0) removed `ha-md-list` and `ha-md-list-item`; custom cards that used them broke, and the team sent fixes to authors of dozens of popular cards ([tinkerologie audit issue](https://github.com/tinkerologie/ha-ausnz-disaster-watch/issues/123)). HA also tracks migrating the top 50 custom cards ([frontend #51686](https://github.com/home-assistant/frontend/issues/51686)).
- 2026.8: cards bundled by integrations failed with "Custom element doesn't exist" ([community thread](https://community.home-assistant.io/t/integrations-custom-cards-stopped-working/1020799)).
- 2026.3 and 2026.4: card-mod styling broke as Material (`--mdc-*`) variables were retired ([thread](https://community.home-assistant.io/t/2026-3-1-breaks-css-code/993548), [thread](https://community.home-assistant.io/t/what-has-changed-in-2026-4-x-regarding-card-mod/1002945)).
- Frontend 20260128.2: a change in tap-action handling duplicated service calls in popular cards ([frontend #29365](https://github.com/home-assistant/frontend/issues/29365)).

Inference: the documented API surface (`hass`, `setConfig`, a few registries) is small and stable, but extensions that style or compose host internals (`ha-*` elements, CSS variables, shadow DOM) are the ones that break, and that is where the most popular extensions live. HA's own docs say those internals are not promised.

### 1.7 The companion apps

- Architecture: the Apple app is a hybrid: a WKWebView shows the unmodified frontend, and native Swift handles onboarding, settings, sensors (reported over an encrypted webhook), notifications, widgets, Shortcuts, Apple Watch, CarPlay templates, Live Activities, Thread credential sharing and Matter commissioning. The Android app wraps an Android `WebView` in a `FrontendScreen`, adding auth handoff, camera and microphone permission prompts, file pickers, downloads, NFC, Matter/Thread, TLS client certificates and renderer-crash recovery ([Apple architecture](https://contributors.home-assistant.io/companion/apple/architecture/), [Android frontend screen](https://contributors.home-assistant.io/companion/android/frontend-screen/)). Documented.
- Bridge: the app loads the frontend with `?external_auth=1`; the frontend expects `window.externalAppV2` or `window.externalApp` (Android) or `window.webkit.messageHandlers` (iOS and macOS) and fails to start without one. Over an "external bus" the frontend sends `config/get` after connecting, and the app replies with capability flags (for example `hasSettingsScreen`, `hasAssistSettings`, `hasSplashscreen`, `canShareMatterDeviceToAppleHome`). Messages flow both ways for native actions such as opening native settings or scanning a QR code ([external bus](https://developers.home-assistant.io/docs/frontend/external-bus), [external auth](https://contributors.home-assistant.io/frontend/reference/external-auth/)). Reported through a search summary of those pages (the direct fetch of the external-bus page returned 404).
- Android bridge v2 uses `WebViewCompat.addWebMessageListener` with origin and frame filtering and requires HA 2026.4.2 or later; v1 uses `addJavascriptInterface` and is kept as fallback ([Android frontend screen](https://contributors.home-assistant.io/companion/android/frontend-screen/)). Documented.
- Costs the maintainers record: the Android frontend screen is "the most complex screen in the app", dropped messages when nothing collects the flow, two bridges to maintain with different security properties, enabling third-party cookies widens the attack surface for some integrations, and the Apple app carries two UI toolkits and legacy code next to new code ([same pages](https://contributors.home-assistant.io/companion/android/frontend-screen/)). Documented.
- Security finding: CVE-2026-44698 describes the native bridge being exposed to all frames, including cross-origin iframes, and the token callback name being interpolated into JavaScript unsanitized, which let an embedded iframe steal the access token; fixed in iOS 2026.4.1 and Android 2026.4.4 ([vulnerability entry](https://codeant.ai/vulnerability-database/cve-2026-44698)). Reported (secondary database, not the HA advisory). Inference: any native bridge must be origin- and frame-scoped from the start, and any third-party iframe in the shell makes that bridge reachable.
- Pro: one UI codebase, instant feature parity, native strengths (sensors, widgets, notifications, car) layered on top. Con: the bridge becomes an API with its own versioning, and native-only features (watch, widgets, CarPlay) are separate UIs that do not share the web extension system. Inference: custom cards and panels do not appear in the native widgets or CarPlay.

### 1.8 Frontend technology and performance

- Documented stack: a single-page app of web components written in TypeScript with Lit, talking to Core mostly over a WebSocket API (a few REST calls). Startup is layered: a tiny bootstrap script checks credentials and opens the WebSocket, then the app shell, then panels (lazy-loaded on open) and dialogs. State is one-way: entity updates reach only components following that entity; registry changes create a new `hass` object; components that need part of the data consume Lit contexts ([architecture](https://contributors.home-assistant.io/frontend/architecture/)). The `ha-*` components are based on Web Awesome (Documented, same page); Material Design components are being retired (Reported, from the card-mod thread above).
- Performance, Reported: GitHub issue [frontend #25579](https://github.com/home-assistant/frontend/issues/25579) "Dashboards unusable on most Tablets due to slow response and hanging" and community threads ([tablets](https://community.home-assistant.io/t/terrible-performance-on-seemingly-most-android-tablets/760318?page=4), [sections view](https://community.home-assistant.io/t/sections-based-dashboard-extremely-slow/782743)) report slow low-end Android tablets, high memory in the Sections view (about 600 MB, 2 GB or more in edit mode in one report), and custom dashboard integrations loaded on every page whether used or not. A 2026 hobby kiosk project replaced stock Lovelace with a custom React app on a Pi 4 at 212 kB gzipped ([project page](https://leapbyte.tech/work/ha-dashboard/)). Inference: wall-mounted low-power displays are the stress case, and they are exactly the boat's helm display.

### 1.9 Design principles, UX research, criticisms

- Published principles ([design principles](https://contributors.home-assistant.io/design/principles/)): three Open Home values, Privacy ("local first"), Choice ("don't favor one brand"), Sustainability ("be careful with change"), and five personality traits: Welcoming ("meet people at their own level. Never make anyone feel stupid for not knowing something"), Candid ("Don't hide complexity behind false simplicity"), Supportive ("Explain what went wrong and what to do next"), Generous ("give people control. No artificial limits, no dark patterns"), Independent. Foundations are color, typography, spacing, motion and accessibility ([design index](https://contributors.home-assistant.io/design/)). Documented. "Don't hide complexity behind false simplicity" is a direct counterweight to a "stupid simple" goal, see Recommendation 5.
- UX research and design posts: [dashboard chapter 1 (2024-03-04)](https://www.home-assistant.io/blog/2024/03/04/dashboard-chapter-1/) introduces Sections and a grid system and records the choice of a predictable "Z-grid" default over a denser one; [2025.9 release notes](https://www.home-assistant.io/blog/2025/09/03/release-20259/) introduces the experimental Home dashboard after reviewing shared dashboards and talking to users; the area-oriented Home dashboard becomes default in [2026.2](https://www.home-assistant.io/blog/2026/02/04/release-20262/). Documented. I found no published research report with methods or participants; the posts say "talked to many of you" only.
- Criticisms with links: learning curve and terminology (see 1.2); breaking changes (1.6); tablet performance (1.8); a nontrivial YAML tail for advanced configuration (Reported); the dashboard editor on touch (my observation, section 6.5); moving developer tools under Settings ([thread](https://community.home-assistant.io/t/put-developer-tools-back/984109)); and the trust model of community content (below).
- Trust model criticism: the Marketplace explicitly places risk on the user (Documented), and a 2026 incident class, the Android/iOS bridge token exposure, shows the cost of loading third-party web content next to privileged native APIs (1.7).

### 1.10 Borrow and avoid

Borrow:

- Settings landing as a short list of cards with a one-line subtitle each ([ha-demo-03-settings-landing.png](screenshots/platforms/ha-demo-03-settings-landing.png)).
- One page per noun with tabs for views of the same data (Integrations, Devices, Entities, Helpers), search at the top and a floating Add button.
- Discovery that proposes and the human confirms; unique IDs to avoid duplicates; `reauth` as a state, not an error.
- A Repairs inbox with an unread count in the nav.
- Card features: typed slots with an `isSupported(hass, context)` test.
- Strategies: generate the default UI from the data model, store only the user's deviations.
- Marketplace in-app, install without restart, and trust warning with an explicit acknowledgment.
- A `config/get` capability handshake between web UI and native shell.
- Per-user sidebar and per-user theme.

Avoid:

- User-visible nouns that describe implementation (integration vs device vs entity vs helper).
- Allowing extensions to restyle and compose host internals, then not promising them (breaks documented 2026.3, 2026.4, 2026.8, 2026.11).
- Letting any extension code run unisolated with the full state object on a privileged page.
- Three tiers (user, advanced mode, admin); HA just removed the middle one.
- Admin tools moved around between releases.
- A performance budget set on a desktop.

## 2. Secondary platforms

Each platform is cut down to one lesson. Claims carry the primary link where I read one.

### 2.1 Homey (Athom): permissions and widgets as web views

- IA (Observed from official docs image, [homey-01-energy-tab-docs.png](screenshots/platforms/homey-01-energy-tab-docs.png)): mobile app bottom tabs Home, Devices, Flow, Energy, More; Dashboards live under More on phones and as a tab on tablets (Reported). Roles are Owner, Manager, Resident and Guest; Guests can control devices and view Flows but not change them, and a community thread says guests cannot be limited to specific devices ([user accounts](https://support.homey.app/hc/en-us/articles/360012615814-Add-and-manage-user-accounts-on-Homey) returned 403 to my fetch, role details Reported; [thread](https://community.homey.app/t/can-we-restrict-what-users-guest-can-see-and-do-in-a-homey-installation/17558)).
- Extension model (Documented, [Apps SDK](https://apps.developer.homey.app/the-basics/app)): an app is a folder with a generated `app.json` manifest (`id`, `version`, `compatibility` semver range of Homey firmware, `sdk: 3`, `permissions`, `platforms: ["local","cloud"]`), plus Flow cards as JSON (`titleFormatted: "Say [[sentence]]"`, typed `args`), drivers with pair views from system templates (`list_devices`, `login_oauth2`, `pincode`, ...) with custom HTML as the escape hatch, and widgets. A widget is an HTML page with an injected `Homey` object (`Homey.ready({height})`, `Homey.api`, `Homey.getSettings`), a declared `height`, per-instance `settings`, and a per-widget `api` map; the platform supplies CSS variables (`--homey-background-color`, `.homey-dark-mode`) ([widgets](https://apps.developer.homey.app/the-basics/widgets)). Features are gated by version (widgets need `>=12.3.0`).
- Permissions: declared in the manifest, and "apps will not automatically update on Homey when new permissions are added" ([permissions](https://apps.developer.homey.app/the-basics/app/permissions)). Documented.
- Isolation: on Homey Pro apps are "sandboxed and chroot'ed" (backend); the docs do not say how widget web views are isolated (unverified). Widgets and custom settings pages do not work on the Cloud variant ([Homey Cloud guide](https://apps.developer.homey.app/guides/homey-cloud)). Documented.
- Native: the same web widgets run in the mobile app's widget picker (Documented).
- Borrow: compatibility range plus permission re-approval on update; explicit `height` contract; JSON-declared automation vocabulary. Avoid: feature tiers across deployment types; the settings page as the only custom UI ("Homey has nothing like a custom app UI", [developer thread](https://community.homey.app/t/custom-app-ui-for-mqtt-based-app/87499), Reported).

### 2.2 openHAB: a semantic model that generates the UI

- IA (Observed, [openhab-01-home.png](screenshots/platforms/openhab-01-home.png), [openhab-02-locations.png](screenshots/platforms/openhab-02-locations.png)): sidebar of user-promoted pages (EMS, Charts, Positions, Floorplan), Chat, Help & About, a lock icon for admin login; bottom tabs Overview | Locations | Equipment | Properties. Docs: "four tabs: a customizable Overview and three auto-generated views of your model by Location, Equipment, and Properties" ([UI docs](https://www.openhab.org/docs/ui/)). The admin Settings and Developer Tools need an administrator login and I did not see them.
- Semantic model (Documented, [model tutorial](https://www.openhab.org/docs/tutorial/model.html)): Location and Equipment are Group Items, Points are Items tagged Measurement/Switch/Control/Status, plus a Property tag (Temperature, Power). The Locations, Equipment and Properties tabs and room-card badges are generated from tags, so the user maintains the model and gets the UI.
- Extension model: Things, Channels, Items and Links connect devices; bindings are OSGi/Java bundles in the core JVM (no process isolation, [bindings dev docs](https://www.openhab.org/docs/developer/bindings/)). UI pages and widgets are YAML component trees (`component: oh-button`, `config`, `slots`, `=expression` for JavaScript), and custom widgets declare `props` with a parameter-schema so the same definition is a form and a component ([building pages](https://www.openhab.org/docs/ui/building-pages.html), [personal widgets](https://www.openhab.org/docs/ui/personal-widgets.html)). `visibleTo: ["role:administrator"]` "only limits visibility and provides no security" ([UI docs](https://www.openhab.org/docs/ui/)).
- Borrow: tags on data create locations, equipment and properties views; one component format for pages, widgets and editors with a code view for escape; a UI-command channel so automations can navigate or open popups. Avoid: several overlapping UIs (sitemaps, Basic UI, HABPanel, Main UI) confuse newcomers ([forum](https://community.openhab.org/t/best-practices-in-creating-an-ui-for-beginners/168217), Reported); hiding things in the UI as if it were access control.

### 2.3 Homebridge UI: plugin configuration from JSON Schema plus custom UI

Closest analog to Signal K plugins: plugins are npm packages installed from the UI, run in the server process, and configured through generated forms.

- IA (Documented from [app.routes.ts](https://github.com/homebridge/homebridge-config-ui-x/blob/latest/ui/src/app/app.routes.ts), v5.30.2 published 2026-11-29): Status dashboard (widgets), Accessories, Plugins, Logs, Support; admin-guarded Config (raw JSON), Restart, Users, Settings, Power options, Platform tools. One app, route guards, user record `{username, name, admin}`.
- Extension model (Documented, [plugin-ui-utils](https://github.com/homebridge/plugin-ui-utils), [template schema](https://github.com/homebridge/homebridge-plugin-template/blob/latest/config.schema.json)):
  - Tier 1: `config.schema.json` with `pluginAlias`, `pluginType`, `singular`, a JSON Schema under `schema`, and hints per property: `x-schema-form` (type, `titleMap`), `condition: {functionBody: "return model.mode === 'password'"}`, and a top-level `layout` array. The host draws the settings form.
  - Tier 2: `"customUi": true` and `homebridge-ui/public/index.html` plus optional `server.js` extending `HomebridgePluginUiServer` (`onRequest(path, fn)`, `pushEvent`, `RequestError`). The server file runs as a child process only while the settings modal is open. Client API on `window.homebridge`: `request`, `getPluginConfig`, `updatePluginConfig`, `savePluginConfig`, `showSchemaForm()`/`hideSchemaForm()` (mix generated and custom), `toast`, `showSpinner`, `i18nCurrentLang`, `userCurrentLightingMode`. Bootstrap 5 classes are injected and themed by the host.
  - A "verified" badge from checklist plus bot checks (valid schema, no post-install scripts, Settings GUI required, no analytics) raises search rank ([Verified Plugins](https://github.com/homebridge/homebridge/wiki/Verified-Plugins), older mirror, current checklist unverified).
- Isolation: custom UI is an iframe described as isolated, but the sandbox keeps `allow-same-origin allow-scripts`, so a plugin page can act as the signed-in user; removing `allow-same-origin` "breaks every custom UI" ([glass-ui release note](https://github.com/mp-consulting/homebridge-config-glass-ui/releases/tag/v2.0.0-beta.0), Reported). Plugins themselves run in the Homebridge process with no sandbox.
- Native: none; web only on port 8581.
- Borrow: the two-tier model and the hybrid `showSchemaForm()` call; a backend that exists only while the page is open; a verified tier rewarded in search. Avoid: calling an iframe isolated while granting same-origin.

### 2.4 Umbrel and CasaOS: the appliance shell

- IA (Observed from vendor images, [umbrel-01-umbrelos-og.jpg](screenshots/platforms/umbrel-01-umbrelos-og.jpg), [casaos-01-dashboard.png](screenshots/platforms/casaos-01-dashboard.png), 2022 capture): a desktop-like home with greeting, widgets row, grid of app icons, search and dock. Each app opens its own full web UI. App store is a separate site with category chips ([umbrel-02-app-store-web.png](screenshots/platforms/umbrel-02-app-store-web.png)).
- Extension model (Documented, [umbrel-apps](https://github.com/getumbrel/umbrel-apps), [schema](https://github.com/getumbrel/umbrel/blob/master/packages/umbreld/source/modules/apps/schema.ts)): an app is `umbrel-app.yml` (`manifestVersion`, `id`, `name`, `tagline`, `category`, `version`, `port`, `gallery`, `dependencies`, `permissions`, `widgets`, `environment`) plus `docker-compose.yml` with an `app_proxy` service that enforces the host login (`PROXY_AUTH_ADD`, `PROXY_AUTH_WHITELIST`). Home-screen widgets are the only host-rendered extension: a manifest `widgets:` entry names a type (`text-with-buttons`, `text-with-progress`, `two-stats-with-guage`, `three-stats`, `four-stats`, `list`, `list-emoji`), a `refresh` interval and a JSON `endpoint` that the OS fetches server-side; no plugin JavaScript runs in the shell ([packaging guide](https://github.com/getumbrel/umbrel-apps/blob/master/.agents/skills/umbrel-package-app/SKILL.md)). CasaOS and ZimaOS stores use one `docker-compose.yml` per app with an `x-casaos` block (`id`, `main`, `index`, `port_map`, `title`, `category`, `version`) ([spec](https://github.com/IceWhaleTech/CasaOS-AppStore/blob/main/docs/specs/compose-and-x-casaos.md)).
- Standards worth copying: "every app should open to a web UI, setup flow, login page, or status page that gives users a clear next step without SSH, CLI access." Community stores exist, unreviewed, with an explicit warning ([umbrel-apps](https://github.com/getumbrel/umbrel-apps)).
- Avoid: proxy-only auth breaks API and mobile clients (Homebox, Frigate cases, [PR 6446](https://github.com/getumbrel/umbrel-apps/pull/6446), [issue 5705](https://github.com/getumbrel/umbrel-apps/issues/5705)); no shared UI, theme or data model between apps, so no cross-app search (Inference); project health: CasaOS's last release was v0.4.15 on 2024-12-19 while the vendor moved effort to ZimaOS 1.8.1 (2026-12-02) (Reported via GitHub API); umbrelOS is PolyForm Noncommercial. Synology DSM was not researched.

### 2.5 Grafana: extension points as named, versioned strings

- IA (Observed on play.grafana.org, [grafana-01-home.png](screenshots/platforms/grafana-01-home.png), [grafana-04-alerts-irm-section.png](screenshots/platforms/grafana-04-alerts-irm-section.png)): left nav Dashboards, Pages, Explore, Drilldown, AI, Alerts & IRM, Machine learning, Testing and Synthetics, Observability, Connections, Administration; top bar with breadcrumb, Search with Cmd+K, a "+" new menu, help. Section landing pages are card grids with a one-line description. Many sections are app plugins (Inference from [plugin types](https://grafana.com/developers/plugin-tools/key-concepts/plugin-types-usage)).
- Extension model (Documented, [plugin.json reference](https://grafana.com/developers/plugin-tools/reference/plugin-json), [UI extensions](https://grafana.com/developers/plugin-tools/reference/ui-extensions-reference/ui-extensions)): four plugin types (panel, datasource, app, renderer). `plugin.json` has `dependencies.grafanaDependency` (semver range), `includes[]` (pages, dashboards, with `addToNav`, `role`), and an `extensions` object with `addedLinks`, `addedComponents`, `addedFunctions`, `exposedComponents`, `extensionPoints`; "components that are not listed here won't work". Code: `new AppPlugin().addLink({ targets: ['grafana/dashboard/panel/menu/v1'], path: '/a/myorg-incidents-app/incidents' })`, `.addComponent({targets, component})`, `.exposeComponent({id, component})`; consumers call `usePluginLinks({ extensionPointId, limitPerPlugin })` or `usePluginComponents` from `@grafana/runtime`. Extension IDs are prefixed (`grafana/` for core, plugin id for plugins) and end in a version (`/v1`). Plugins must be signed unless explicitly allowed ([signing](https://grafana.com/developers/plugin-tools/publish-a-plugin/sign-a-plugin)).
- Isolation: frontends run in the host page. The frontend sandbox was a public preview from 11.5; Grafana decided "not to progress this feature to general availability", deprecated it in 13.3 (notice dated 2026-10-27) and plans removal in 13.4 ([notice](https://grafana.com/whats-next/2026-10-27-the-plugin-frontend-sandbox-is-now-deprecated-and-will-be-removed-in-grafana-v134/)). Documented. Backend plugins are separate processes over gRPC ([backend plugins](https://grafana.com/developers/plugin-tools/key-concepts/backend-plugins/), Reported through fetch summary).
- Versioning pain: Grafana 12 removed the older extension hooks in favor of `usePluginLinks` and `usePluginComponents`; Angular was removed ([PR 99760](https://github.com/grafana/grafana/pull/99760), Reported).
- Native: web only (no source for a native story).
- Borrow: prefixed, versioned extension-point IDs declared in the manifest so the host knows what a plugin contributes without running it; command palette as an extension point (`grafana/commandpalette/action`, Reported); separate "panel", "datasource" and "app" roles. Avoid: a post-hoc sandbox; declaring the same ID in two places where a typo fails silently.

### 2.6 VS Code: contribution points and a narrow escape hatch

- IA (Observed, [vscode-01-web.png](screenshots/platforms/vscode-01-web.png), [vscode-02-command-palette.png](screenshots/platforms/vscode-02-command-palette.png), [vscode-03-extensions.png](screenshots/platforms/vscode-03-extensions.png); Documented [UX guidelines](https://code.visualstudio.com/api/ux-guidelines/overview)): Activity Bar, Primary and Secondary Sidebar, Editor area, Panel, Status Bar, Command Palette.
- Extension model (Documented, [contribution points](https://code.visualstudio.com/api/references/contribution-points)): `package.json` with `contributes`: `commands` (`{command, title, category, icon, enablement}`), `menus` keyed by location with `when` clauses, `viewsContainers` (`activitybar`, `panel`), `views`, `configuration` (JSON Schema, scoped), `keybindings`, `themes`, `walkthroughs`, `customEditors`. `activationEvents` (`onCommand`, `onView`, `onStartupFinished`; `*` discouraged) load code lazily; since 1.74 contributed commands and views need none ([activation events](https://code.visualstudio.com/api/references/activation-events)). `engines.vscode` is the compatibility range.
- Isolation: none for security: "The extension host has the same permissions as VS Code itself"; trust is publisher prompts, signed packages and scanning ([runtime security](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security)); per-extension permissions have been requested since 2018 ([issue 52116](https://github.com/microsoft/vscode/issues/52116)). Extensions get no UI object, only the `vscode` API: arbitrary UI lives in webviews, "an `iframe` within VS Code that your extension controls", used "sparingly" and "resource heavy", with `postMessage` both ways ([webview guide](https://code.visualstudio.com/api/extension-guides/webview)). Documented. The statement "extensions cannot touch the DOM" is my inference from these pages, not a quoted rule. The web build runs extensions in a WebWorker host ([extension host](https://code.visualstudio.com/api/advanced-topics/extension-host)).
- Borrow: manifest contributions with `when` context keys let the host build menus, palette and shortcuts without running plugin code; one command registry feeds palette, buttons, shortcuts and accessibility; web and desktop hosts share one API. Avoid: full-privilege plugin code, webviews as the default route to UI, `*` activation.

### 2.7 Shopify admin: rendering third-party UI natively in the host

- IA: Observed only from vendor diagrams ([shopify-01](screenshots/platforms/shopify-01-app-extensions-overview.png), [shopify-02](screenshots/platforms/shopify-02-app-home-building-blocks.png)); there is no public admin demo. Admin sidebar: Home, core resources, sales channels and apps, Settings; merchants can pin apps; each app opens "App Home", an iframe inside the admin chrome whose title bar and nav menu are drawn by the host through App Bridge web components ([overview](https://help.shopify.com/en/manual/shopify-admin/shopify-admin-overview), [app home](https://shopify.dev/docs/apps/build/app-home)). Exact label order not verified.
- Extension model (Documented, [admin extensions](https://shopify.dev/docs/api/admin-extensions), [checkout](https://shopify.dev/docs/api/checkout-ui-extensions)): `shopify.extension.toml` with `api_version`, `[[extensions]] type = "ui_extension"` and `[[extensions.targeting]] target = "admin.product-details.block.render"`. Target types are action, bulk action, block (a card the merchant must add and pin), configuration, print action, runnable. Code renders host-provided web components (`<s-admin-block heading="...">`) and reads `shopify.data`; "built with remote-dom, Shopify's library for cross-platform UI". Polaris web components for the iframe surface.
- Isolation: checkout UI extensions run in "an isolated sandbox, separate from the checkout page", in a Web Worker with no DOM, a 64 KB bundle limit and capability-gated network access. For admin UI extensions I could not confirm worker isolation. Dated API versions are supported for at least 12 months; docs now show `2026-10`.
- Native: remote-dom is described as cross-platform; whether the mobile admin renders extensions natively was not confirmed.
- Borrow: extension targets as string IDs by surface and shape; the host renders from a fixed component vocabulary, so density, touch size and native shells are host decisions; the merchant places blocks, the developer only offers them; a size budget; dated API versions with a support window. Avoid: a library moved from React to web components with documented gaps and a CDN dependency ([migration guide](https://shopify.dev/docs/apps/build/app-home/migrate-from-polaris-react)), which would fail offline aboard; an iframe as the default surface.

### 2.8 CarPlay and Android Car App Library: templates for safety-relevant contexts

- Model (Documented, [CarPlay Developer Guide, October 2026](https://developer.apple.com/download/files/CarPlay-Developer-Guide.pdf), [Android Car App Library](https://developer.android.com/training/cars/apps)): the app supplies data and actions; the OS renders from a fixed set of templates. CarPlay: action sheet, alert, grid, list, tab bar, voice control, contact, information, map, now playing, point of interest, search; templates allowed depend on the app's entitlement category, and an unsupported template "triggers an exception at runtime" ([carplay-02-template-matrix.png](screenshots/platforms/carplay-02-template-matrix.png)). Template stack depth is capped at 2, 3 or 5 by category. Grid: up to eight items ([carplay-03](screenshots/platforms/carplay-03-grid-template.png)); lists may be dynamically limited to 12 ([carplay-04](screenshots/platforms/carplay-04-list-template.png)). Driving-task apps: "Do not periodically refresh data items in the CarPlay UI more than once every 10 seconds (for example, no real-time engine data)" and no UI for tasks such as account setup or detailed settings. Android: client-host architecture; a `CarAppService` with `Session` and `Screen`s returns templates; a task may use at most five templates; the host reports item limits at runtime through `ConstraintManager`; an IoT category (garage door, lights) uses `GridTemplate` ([architecture diagram](screenshots/platforms/androidcar-01-client-host-architecture.png), [IoT apps](https://developer.android.com/training/cars/apps/iot.md.txt)).
- Review: access is gated by an Apple entitlement per category and by Google Play review; secondary reports call both slow and opaque ([AppleInsider](https://appleinsider.com/articles/26/10/14/how-carplay-entitlements-work-and-why-theyre-a-problem-for-homeview), Reported).
- Native: separate Swift and Kotlin stacks per OS (Inference from the two APIs).
- Borrow: a fixed vocabulary guarantees legibility and touch size; the host tells the plugin its limits at runtime; depth limits keep flows short; a category declaration decides which templates a plugin may use; "crew mode must never require admin screens". Avoid: manual review as the only gate; a closed set with no escape hatch for something like a chart.
- Apple Home/HomeKit was not researched.

## 3. Comparison of extension models

| Platform | Declarative tier (host renders) | Code tier | Isolation of UI code | Theming | Versioning | In native app |
|---|---|---|---|---|---|---|
| Home Assistant | config flow schema forms, strategies generate config, card features with `isSupported`, YAML themes | custom cards, panels, badges (web components in the host page); Python integrations | None for cards; `embed_iframe` option for panels; `require_admin` | CSS variables, per-user theme; internals "not guaranteed" | HA release number; no manifest compat for cards; many 2026 breaks | Same web frontend in a WebView plus a versioned native bridge; native widgets and CarPlay are separate |
| Homey | Flow card JSON, pair view templates, manifest | Widgets and settings pages as web views with injected `Homey` | Backend sandbox on Pro; UI isolation not documented | Platform CSS variables and classes | `compatibility` semver range, `sdk: 3`, permissions re-approved on update | Widgets run in mobile app |
| openHAB | YAML component trees with config-description props, semantic tags | Java bindings (in JVM); JS expressions in widgets | None; `visibleTo` is not security | Framework7 CSS variables | Core version | Mobile apps render sitemaps; Main UI in web view |
| Homebridge | `config.schema.json` forms (`x-schema-form`, `condition`, `layout`) | `customUi` iframe plus child-process `server.js` | Iframe with `allow-same-origin` (not isolated in practice) | Host injects Bootstrap 5 and light/dark flag | npm `engines`, feature detection | None (web only) |
| Umbrel / CasaOS | manifest, host-rendered widgets from JSON endpoint | whole app in its own container with its own UI | Container plus login proxy | Widgets only | `manifestVersion`, app `version` | Per-app mobile apps; no shared shell API |
| Grafana | `plugin.json` includes, extension declarations, provisioning | React panels, apps, datasources; Go backends | Same page; sandbox preview cancelled (13.3 deprecation) | Theme tokens from `@grafana/ui` | `grafanaDependency` range; versioned extension point IDs; hooks removed in 12 | None |
| VS Code | `contributes` (commands, menus, views, config, themes) with `when` | Extension host code; webviews | Same permissions as VS Code; webview is an iframe | `--vscode-*` variables and theme colors | `engines.vscode` range | Same API on desktop (Node) and web (WebWorker) hosts |
| Shopify admin | `shopify.extension.toml` targets; host-rendered web components | Extension code and iframe App Home | Checkout: Web Worker sandbox, 64 KB; admin: unverified; App Home: iframe | Host owns look; Polaris | Dated `api_version`, 12-month support | remote-dom is cross-platform (mobile unconfirmed) |
| CarPlay / Android Auto | Templates are the whole UI | None in the head unit (app logic runs on the phone or in its own process) | Host renders; app never draws | Host-owned | iOS version gates; Car App API levels | Native only, separate stacks |

Inference from the table: no platform here has both a rich third-party UI in the host page and enforced isolation. Platforms that need safety (CarPlay, Android, Shopify checkout) are template-only. Platforms with rich code (HA, Grafana, VS Code) have unisolated code and pay in breakage and trust.

## 4. Information architecture patterns: everyday use vs administration

| Platform | How they separate crew-facing use from admin | Evidence |
|---|---|---|
| Home Assistant | One app. Non-admins keep dashboards, lose Settings, Marketplace, Edit dashboard. Advanced-mode toggle removed in 2026.6. Per-user sidebar. | [user configuration](https://www.home-assistant.io/docs/configuration/user-configuration/), [roadmap #54](https://github.com/OpenHomeFoundation/roadmap/issues/54) |
| openHAB | One app, admin area behind a role; dashboards (Overview, Locations, Equipment, Properties) generated from the model | [UI docs](https://www.openhab.org/docs/ui/) |
| Homey | One app, four roles; Flow and settings visible by role | [accounts](https://support.homey.app/hc/en-us/articles/360012615814-Add-and-manage-user-accounts-on-Homey) (Reported) |
| Homebridge | One app, route guards for Config, Users, Settings, Restart | [app.routes.ts](https://github.com/homebridge/homebridge-config-ui-x/blob/latest/ui/src/app/app.routes.ts) |
| Umbrel / CasaOS | One login, then an app grid; the OS settings sit in the same shell | Observed (vendor images) |
| Grafana | Same nav for all; Administration section gated by role | [preferences](https://grafana.com/docs/grafana/latest/administration/organization-preferences/) |
| VS Code | Same workbench; the Command Palette exposes everything | Observed |
| Shopify | Apps for staff; Settings gated by staff permissions; merchants arrange blocks | [admin extensions](https://shopify.dev/docs/api/admin-extensions) |
| CarPlay | Setup and settings are banned from the driving UI | [CarPlay guide p6](https://developer.apple.com/download/files/CarPlay-Developer-Guide.pdf) |

Pattern: every platform uses one app with role gating and one entry point (Settings, Administration, a lock icon) to the admin area, and none maintains two separate apps. The everyday side is a generated or lightly curated home built from a place hierarchy (HA areas, openHAB Locations). The admin side is a list of nouns with tabs and tables.

## 5. Patterns for specific problems

### 5.1 Onboarding and discovery

HA: a first-run wizard that ends with "We found compatible devices" and a persistent "For you" card for new discoveries; the human confirms, and uniqueness is automatic. Umbrel: apps must open to a usable page with no SSH. openHAB: discovery is a service per binding. Homebridge: plugins appear in search, verified first. Inference: discovery should propose, never act; and onboarding should end on a usable home screen, not on settings.

### 5.2 Plugin configuration

Three shapes recur: schema-generated forms (HA config flow, Homebridge `config.schema.json`, openHAB config descriptions, Umbrel `environment`), guided multi-step flows (HA steps, Homey pair views), and custom UI as an escape hatch (Homebridge iframe, Homey settings page, HA custom panel). Homebridge's `showSchemaForm()` lets a custom page embed the generated form, so the escape hatch need not replace everything.

### 5.3 Health and repairs

HA is the only platform here with a first-class inbox: Repairs with a sidebar count and per-issue fix flows, separate from the notification drawer and from the Apps list's Running status. Homebridge shows per-plugin status and logs; Homey and Umbrel show app status. Inference: health data (what is broken, why, what to do) belongs in one place with a count visible from the nav, and plugins should be able to raise an issue with a fix action.

### 5.4 Search and command palette

VS Code (palette), Grafana (Cmd+K, extension point `grafana/commandpalette/action`), and HA 2026.2 quick search (Cmd+K, categories Navigate/Commands/Entities/Devices/Areas) converge on a single keyboard-first launcher. Umbrel's shell also has search. Only Grafana documents it as an extension point (Reported). Inference: on a touch display, the same launcher must be reachable by a visible button, since none of these is touch-first.

### 5.5 Dashboard editing on touch

HA's edit mode ([ha-demo-05-dashboard-edit-mode.png](screenshots/platforms/ha-demo-05-dashboard-edit-mode.png)) replaces the toolbar with an orange bar, shows dashed add targets and per-section handles and menus, and offers undo and redo. Observed: handles and menu buttons are about 20 px in a 1440-wide capture, and the section drag handle is a two-line icon; the mobile view ([ha-demo-06-mobile.png](screenshots/platforms/ha-demo-06-mobile.png)) has no edit affordance until the menu is opened. Inference: HA's editing is built for a pointer. Homey and openHAB keep an editor with a code view alongside. Reported issues: dashboards slow in edit mode on tablets (1.8), and in Homey a slider inside a widget conflicts with dashboard scrolling ([forum](https://community.homey.app/t/homey-dashboards-megathread/116963?page=3)).

## 6. Recommendations for this project

Each is a design recommendation (Inference) tied to the evidence above.

1. **Two tiers of contribution: declarative first, code second.** A plugin should be able to ship a useful settings form, status, tile, command and page entry with only a manifest and a schema. Evidence: Homebridge `config.schema.json`, HA config flow, VS Code `contributes`, Umbrel widgets, CarPlay and Android templates; every platform built a declarative tier and every platform's ecosystem breakage is concentrated in the code tier (HA 2026 breaks, Grafana 12).
2. **Crew surfaces are host-rendered from typed data.** Tiles, gauges, lists and status rows are drawn by the shell from a small component vocabulary (value, gauge, switch, list, chart, map). Plugins describe data and actions, the host guarantees legibility, touch targets, themes and native rendering. Evidence: Umbrel widgets, Shopify remote-dom, CarPlay and Android templates, HA card features (`isSupported`); templates also make the same plugin render in a native shell.
3. **Third-party code runs behind a message boundary from day one.** Custom pages and widgets load in an opaque-origin iframe or worker with a versioned postMessage API, never in the host page and never with same-origin. Evidence: HA cards unisolated (breaks, trust warnings), Homebridge `allow-same-origin`, Grafana's sandbox cancelled after two years, VS Code full-privilege host, HA bridge exposed to iframes (CVE-2026-44698). Decide at API design time; retrofitting failed at Grafana.
4. **Named, versioned extension points declared in the manifest.** Use prefixed IDs with a version suffix (`app/dashboard/tile/v1`), a `compat` range for the host API, permissions declared and re-approved on update, and dated or numbered API versions with a stated support window. Evidence: Grafana `extensions` and `grafanaDependency`, Homey `compatibility` and permissions, Shopify 12-month versions, Android API levels, HA's untyped internals breaking on every release. Publish a rule that anything not in the manifest-visible API is not supported.
5. **A simple place-and-thing model that the shell can generate from.** Expose three user-facing ideas at most (places or zones, systems or equipment, data), tag data into them (openHAB Location/Equipment/Property, HA areas), and generate the default home from tags with a strategy-like generator the user then edits. Keep "plugin", "provider", "source" and "path" in the admin vocabulary only. Evidence: HA's concept cost (1.2) and the Home dashboard fix, openHAB auto-generated tabs. Counterweight, from HA's principles: "Don't hide complexity behind false simplicity", so keep a path to raw data (HA Tools, section 1.1) in the admin area.
6. **One app, two modes, enforced on the server.** Crew mode is the default; admin mode is one entry (Settings, with the lock) behind a role, the same as HA, Homebridge and openHAB, and admin functions must be enforced by the server API, not only hidden. Do not add a middle "advanced" toggle (HA removed it in 2026.6). Crew mode never needs admin screens (CarPlay rule). Per-user sidebar and theme.
7. **Settings as a short list of described destinations, with Connections first.** Landing page of cards with a subtitle (HA settings, Grafana section pages), a destination for hardware and data connections (HA Connectivity page shows serial, Modbus, MQTT; observed), Plugins and Apps with installed state, System with Updates, Repairs, Logs, Backups, and Tools for inspection. One page per noun, tabs for alternate views of the same data, search at the top, one primary add button.
8. **A command palette in the shell from the first release, as an extension point.** Plugins contribute commands, navigation targets and searchable data; the same registry feeds touch buttons and shortcuts. Evidence: VS Code commands, Grafana `commandpalette/action`, HA 2026.2 quick search. Provide a visible button as well, because none of these is touch-first.
9. **One health inbox with fix actions and a count in the nav.** Plugins raise issues with severity, plain-language cause, and an optional guided fix; show the count next to Settings; keep it separate from transient notifications. Evidence: HA Repairs, `reauth` flow, Umbrel's requirement for a usable status page, Homebridge per-plugin logs.
10. **In-app plugin discovery with trust tiers, working offline.** Browse, install and set up in one flow with no restart if possible, show verified and community tiers, require explicit acknowledgment for unreviewed code, and run automated checks (schema validity, manifest, permissions) instead of manual review as the only gate. Ship all UI assets from the device with no CDN, since boats have no reliable internet. Evidence: HA Marketplace, Homebridge verified badge, Umbrel community stores, Shopify's CDN dependency, CarPlay's slow manual review.
11. **Treat the low-power touch display as the performance baseline and design editing for touch.** Budget for a Pi-class server and a cheap tablet or helm display; only subscribe to the data the visible tiles need; lazy-load plugin code; make edit mode use 44 px or larger targets and a lock so crew cannot rearrange by accident. Evidence: HA tablet performance reports, the React-on-Pi kiosk rewrite at 212 kB, Homey slider-versus-scroll conflict, HA edit-mode handles.
12. **Native shell is the same web UI plus a small versioned bridge.** A WebView hosts the UI; a capability handshake (`config/get` style) reports what the shell can do; the bridge is origin- and frame-scoped; native-only surfaces (widgets, watch, car) consume the same declarative tiles instead of becoming separate UIs. Evidence: HA companion architecture, its two-bridge maintenance cost and the 2026 token-exposure CVE, Homey widgets in the mobile app, CarPlay templates.

Not recommended, with evidence: a separate admin app (no platform here does it); a free-form plugin DOM in the host page (HA, Grafana); a manual review gate as the only trust control (CarPlay, Google Play reports); a "simple mode" toggle (HA removed it).

## 7. What I could not verify

- Home Assistant: the Home dashboard itself, the Add integration dialog, the quick-search UI and the Developer tools pages were not reachable in the demo; their descriptions come from release notes. The Areas page was empty in the demo. The integration-side Repairs API argument names and `window.customCards` registration fields were not on a primary page I could read. The external-bus page returned 404; its message names come from a search summary. The CVE detail comes from a secondary vulnerability database. The `probatio` naming in the config flow page was reported by the fetch tool; I did not cross-check it against the repository. Per-resource permissions and exact sidebar defaults for non-admin accounts are not documented in what I read. No published UX research report with methods was found.
- Homey: widget and settings isolation, the contents of More, role details (support page returned 403).
- openHAB: admin screens (login required); how widget `=expression` code is evaluated and sandboxed (docs page 404).
- Homebridge: no public UI demo; the official schema reference did not render, so key details come from real plugin schemas; the verified-plugin checklist is from an older mirror.
- Umbrel and CasaOS: whether the shell embeds apps in iframes, multi-user behavior, system app list; demo.casaos.io unreachable; the CasaOS image is from 2022.
- Grafana: how the sandbox worked internally; the full list of core extension points (from a search summary).
- VS Code: that all extensions share one host process and the Nx Console incident (secondary sources).
- Shopify: exact sidebar order, whether admin UI extensions run in a worker, whether the mobile admin renders extensions natively.
- CarPlay and Android: review duration and complaints are secondary reports; Apple Home was not researched; Synology DSM was not researched.
- Signal K side: this document does not describe the current Signal K admin UI or plugin system, which other research files cover.

## 8. Screenshot credits

All captured 2026-12-20 with headless Chromium (Playwright) from public pages without logins or account creation, except where the source is a vendor image or PDF.

| File | Shows | Source |
|---|---|---|
| ha-demo-01-overview.png | Default dashboard with areas, tiles, update entities | https://demo.home-assistant.io/ |
| ha-demo-03-settings-landing.png | Expanded sidebar and Settings landing | https://demo.home-assistant.io/#/config/dashboard |
| ha-demo-05-dashboard-edit-mode.png | Dashboard edit mode | https://demo.home-assistant.io/ (edit button) |
| ha-demo-06-mobile.png | Dashboard at 390 px, touch emulation | https://demo.home-assistant.io/ |
| ha-demo-10-devices-services.png | Integrations tab | https://demo.home-assistant.io/#/config/integrations/dashboard |
| ha-demo-11-automations.png | Automations list | https://demo.home-assistant.io/#/config/automation/dashboard |
| ha-demo-13-apps.png | Apps (add-ons) list | https://demo.home-assistant.io/#/config/apps/installed |
| ha-demo-14-marketplace.png | Marketplace browse (mock data) | https://demo.home-assistant.io/#/marketplace/browse |
| ha-demo-15-connectivity.png | Connectivity page | https://demo.home-assistant.io/#/config/connectivity |
| ha-demo-16-people.png | People and Users | https://demo.home-assistant.io/#/config/person |
| ha-demo-17-system.png | System page | https://demo.home-assistant.io/#/config/system |
| ha-demo-18-tools.png | Tools (YAML tab) | https://demo.home-assistant.io/#/config/tools/yaml |
| ha-demo-21-notifications.png | Notifications drawer | https://demo.home-assistant.io/ |
| ha-demo-23-repairs.png | Repairs, empty state | https://demo.home-assistant.io/#/config/repairs |
| ha-demo-24-devices.png | Devices table | https://demo.home-assistant.io/#/config/devices/dashboard |
| openhab-01-home.png, openhab-02-locations.png, openhab-04-ems.png | Main UI as anonymous visitor | https://demo.openhab.org/ (overview, locations, page/EMS) |
| homebridge-01-plugin-ui-utils-custom-ui.png | Wireframe diagram, not a real screenshot | https://user-images.githubusercontent.com/3979615/97826339-73d83500-1d15-11eb-8a14-a2a8e4895959.png (in https://github.com/homebridge/plugin-ui-utils README) |
| homey-01-energy-tab-docs.png, homey-02-widget-text-classes-docs.png | Official docs images | https://apps.developer.homey.app/the-basics/devices/energy.md, https://apps.developer.homey.app/the-basics/widgets/styling.md |
| umbrel-01-umbrelos-og.jpg | Vendor marketing image | https://umbrel.com/og/umbrelos.jpg |
| umbrel-02-app-store-web.png | App store website | https://apps.umbrel.com/ |
| casaos-01-dashboard.png | Vendor image (dated July 2022), converted from WebP | https://casaos.net/assets/images/casaos-dashboard.webp |
| grafana-01-home.png to grafana-04-alerts-irm-section.png | Home, dashboards, Explore, Alerts & IRM landing | https://play.grafana.org/ |
| vscode-01-web.png to vscode-03-extensions.png | VS Code for the Web, palette, Extensions view | https://vscode.dev/ |
| shopify-01-app-extensions-overview.png | Vendor diagram | https://shopify-assets.shopifycdn.com/shopifycloud/shopify-dev/production/assets/assets/images/api/app-extensions-overview-with-LWTIK-zM.png |
| shopify-02-app-home-building-blocks.png | Vendor diagram | https://shopify-assets.shopifycdn.com/shopifycloud/shopify-dev/production/assets/assets/images/apps/build/app-home-building-blocks-Dzpq2G8j.png |
| carplay-01-entitlements.png to carplay-04-list-template.png | Pages of Apple's CarPlay Developer Guide (October 2026), rendered at 80 dpi | https://developer.apple.com/download/files/CarPlay-Developer-Guide.pdf |
| androidcar-01-client-host-architecture.png | Vendor diagram | https://developer.android.com/static/training/cars/images/cal-client-host-architecture.png |
