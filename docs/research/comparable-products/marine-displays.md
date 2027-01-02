# Marine displays and onboard systems

How do Navico, Garmin, Raymarine, Furuno, Victron and OpenBridge lay out their screens, settings and alarms, and which of them can show a Signal K web UI?

- **Examined:** makers' manuals and pages, source code, reviews and forums, on 2026-12-20 unless a fact carries its own date
- **Versions:** named beside each fact, since they differ by maker and display
- **Informs:** [the Home spec](../../specs/home.md)

"Source fact" means stated in a cited document. "Inference" means my reading of the evidence. Section 11 lists what could not be verified. Screenshots are credited in section 12. They are other companies' images, so they are not in this repository.

## 1. Summary

Every major multifunction display (MFD) maker has converged on the same skeleton: a home button that opens a grid of apps, full-screen apps that can be combined into saved split-screen pages, a swipe-down or power-key panel for brightness, day/night and standby, one-action MOB, severity-colored alarms that persist until acknowledged, and a settings area behind a gear. The convergence is real, so our users will expect it.

The makers diverge on what happens next. Settings are several levels down (Garmin, per Panbo), alarm history is ephemeral (Navico clears it at power-on), third-party integration is partner-gated (Raymarine signed APKs, Furuno partner list, Garmin OneHelm), and some sailors want more speed, customization and diagnostics from the newest Navico generation.

Victron's GUI v2 is the best open reference for plugin-extensible navigation. OpenBridge is a strong reference for palettes and alert components, but aimed at ship bridges rather than leisure boats (dense defaults, AGPL).

Today a Signal K web UI can be shown on Navico Zeus 3S/Zeus3 and Simrad NSS evo3S displays (Chromium 69, verified by a Signal K plugin), and probably on some Garmin GPSMAP and Raymarine Axiom models through partner-style discovery. The newest Navico generation (Zeus S, SR, SRX, NSX, NSS 4) uses a different browser that is not verified for our purposes.

## 2. B&G Zeus in depth

### 2.1 What is current

B&G sells two software platforms side by side. Source: [bandg.com](https://www.bandg.com/zeus-sr/) product pages list Zeus S, Zeus S Ultrawide, Zeus SR, Zeus3S Glass Helm and Zeus 3S as current series.

| Series | Platform | Evidence |
|---|---|---|
| Zeus 3S, Zeus3S Glass Helm | Navico's previous OS. Manual software version 25.2 (PDF dated Aug 2025). | [Zeus 3S Operator Manual 25.2](https://cozicotyxmabvebwegjc.supabase.co/storage/v1/object/public/product-downloads/zeus3s/zeus-s-operator-manual-cf26a2.pdf). Panbo says the previous OS "was Linux based" ([NSS 4 review](https://panbo.com/simrad-nss-4-a-new-simrad-flagship-chart-plotter/), 2025-03-03). |
| Zeus S, Zeus S Ultrawide (7, 9, 12 inch plus ultrawide), Zeus SR (10, 12, 16 inch), Zeus SRX | NEON, Navico's newer OS. System guide covers software 2.1 (PDF dated May 2025). | [System Guide NSS 4, Zeus SR, NSX, Zeus S](https://productimageserver.com/literature/ownersManual/107358OM.pdf). Panbo calls NEON "Android based" ([NSS 4 testing](https://panbo.com/simrad-nss-4-preliminary-on-the-water-testing/), 2025-06-19); the same site's NSX debut article does not say so itself. |

Zeus SR launched in early 2025 (quick start guide PDF dated Dec 2024; forum threads from Feb 2025). It adds an 8-core processor, a "smartphone-like" interface, a touchscreen plus a rotary wheel and keypad, and Cruise, Race and Anchor modes ([bandg.com/zeus-sr](https://www.bandg.com/zeus-sr/), marketing text; the system guide does not describe modes, so treat the mode feature as marketed but not manual-verified).

NEON 2.5 is described by a dealer blog dated 2026-11-13 as "one of the biggest updates so far," available for Zeus S, S Ultrawide, SR and SRX. It replaces the home page with an Activities Bar (top, right or bottom, hideable) and an App Drawer, adds light and dark themes, a redesigned quick access menu, a status bar for radar, autopilot, GPS and connections, six-way split screen on SR/SRX, a CZone app, and B&G "What if?" and sailing panel features ([Alter Marine](https://www.marine.ee/en/neon-2-5-software-update-for-simrad-and-bg-displays/)). I could not find the 2.5 manual. A forum post dated 2026-06-03 already reports on a "2.5 upgrade" ([Sailing Anarchy](https://forums.sailinganarchy.com/threads/zeus-s-family-2-5-upgrade-initial-bug-report.257575/)), so the 2.5 release date is unclear. The IA below describes software 2.1; 2.5 moves the home grid into an App Drawer.

### 2.2 Zeus S and SR (NEON 2.1) information architecture

Source: System Guide, software 2.1 ([PDF](https://productimageserver.com/literature/ownersManual/107358OM.pdf)).

```
Screen
  Status bar (time, cloud sync, navigation, internet) 
  Quick access menu (swipe down from top, or press power key)
    Standby, Screen lock, Screenshot, Connect to mobile app,
    Night mode, Brightness slider, Sync, MOB, Power off
  Activity bar (side strip; show/hide)
    Pinned apps (top) | divider | recent (unpinned) apps
    Waypoint button (drop waypoint at vessel position)
    Home button (badge = number of alerts needing attention)
  Control bar (swipe in from the left edge; cannot be hidden while a controller is in use)
    Controllers: Audio, Autopilot, CZone digital switching,
      Mercury engines (cruise, troll), Trolling motor, Lighting
    A controller can be floated off the bar and dragged anywhere
  Home screen (overlay)
    Alerts list, Settings, Status bar, Exit (return to last app)
    App grid: MOB, Chart, Radar, Echo, SideScan, DownScan, Instruments,
      Waypoints & Routes, Tracks, Tides, Fuel, X-Chart Manager,
      Mercury, Video input, IP camera, New split
    Custom app groups ("splits"): drag apps into a named layout, pin it
  Alerts
    Currently active | Unread | History (since last power-on)
  Settings
    Your vessel
    Connectivity (Wi-Fi, hotspot, Ethernet, mobile app)
    Boat network: Devices, Sources, Damping, Device grouping, NMEA 2000
    Security (4-digit PIN tied to an account)
    Alerts (rules, siren)
    Vessels & targets
    Display (display size, light/dark theme, custom keys, activity bar, beeps)
    General (about, updates, reset, simulation, service report)
    Account (backups), Preferences (language, units, time)
```

The app/page/split model: an app is a full-screen unit. Apps can be grouped into a named split layout, and the same app can appear twice with different settings (two charts at different zoom, two radar ranges). The app pinned at the top of the activity bar opens at boot. Closing an unpinned app removes it from the bar; closing a pinned one leaves its icon.

Gestures (source facts): swipe down from the top opens quick access; swipe up or tap anywhere hides it; swipe an alert to the right to mute it; swipe in from the left edge shows the control bar; touch and hold an app to close, pin, unpin, edit or delete; drag and drop to build splits; pinch to zoom the chart; the 2.1.542 update added pinch and "tap-tap-drag" zoom to radar ([release notes](https://downloads.bandg.com/software/index.html?r=6028)).

Physical controls: NSS 4 and Zeus SR have Home, App menu, scroll wheel, Exit, Waypoint, Power and customizable keys (one on 10 inch, two on 12 and 16 inch), configurable with short and long press actions. Zeus S has only a power button and the touchscreen. Pressing power opens quick access; repeated presses cycle brightness presets; hold to power off. Panbo notes the wheel "is only a wheel primarily used for zooming," so panning needs the touchscreen, and that Simrad's research found "very few boaters try to fully control a touch screen chart plotter with the hardware inputs" ([Panbo](https://panbo.com/simrad-nss-4-preliminary-on-the-water-testing/)).

MOB: an icon in quick access and an app on the home grid create a MOB waypoint at the vessel's position and open the MOB app. Release 2.1.542 added a MOB button to the power menu. The activity bar has a separate one-tap waypoint button.

Alerts (software 2.1): three message types. An alarm stays until muted and is accompanied by the siren if enabled. A warning stays until muted. A notification disappears after 15 seconds. Muting leaves a badge on the home button until the condition resolves. The list has Currently active, Unread and History sections, and "only displays alerts generated since the unit was last turned ON." Rules (message type and trigger value) are editable in Settings, and the touchscreen unlocks itself to show alarms and warnings even if locked.

Lock and wet use: Screen lock is in quick access and the power key unlocks. A "Water mode" status icon indicates "the screen is less responsive due to water on the display." The guide does not explain how water mode is entered.

Customization and sources: display size scale, light and dark theme, custom key actions, activity bar visibility (NSS 4 and Zeus SR only), keypad and touch beep volume. Sources are automatic or manual per data type; damping is per display; device grouping shares brightness and night mode across displays on the same NMEA 2000 network ("Default" group, plus separate groups). Power control uses the unit's yellow wire.

### 2.3 Zeus 3S (previous OS, software 25.2) information architecture

Source: [Zeus 3S Operator Manual](https://cozicotyxmabvebwegjc.supabase.co/storage/v1/object/public/product-downloads/zeus3s/zeus-s-operator-manual-cf26a2.pdf), software 25.2.

```
Home page (Pages/Home key or button)
  Settings button, Toolbar, Status bar, Application buttons,
  Close, System Controls button, Favorites bar, MOB button
  Application buttons (long press shows predefined split pages)
    Chart, SailSteer, Race, Time/Wind plots, Autopilot, Radar,
    Echosounder, ForwardScan, Instruments (up to ten dashboards),
    Weather, Video, Audio, ...
  Toolbar (scrolls): Waypoints, Tides, Alarms, Vessels (AIS, DSC),
    Trip calculator, Race timer, Sun/Moon, Storage, Find, Phone, Store;
    H5000 or sailing processor icon appears when detected
  Favorites bar: preconfigured and user pages (single or multi-panel),
    page editor with drag and drop; also pops up on any page via long press on Home
  Settings: Language, Boat settings, Text size, Key beeps, Time,
    Satellites, PIN code, Restore defaults, Power control,
    Advanced, Registration, About (service assistant), Services
Application page
  Panel(s) with a panel menu; Instrument bar (Bar 1 global or per page, Bar 2 per page);
  Control bar (autopilot, etc.)
System Controls dialog (power key, button, or swipe down from the top)
  Standby, Brightness, Night mode, Touch lock, Instrument bar on/off,
  Adjust splits, Registration, Synchronize my data
```

Interaction model: only one panel on a multi-panel page is active at a time (outlined); only the active panel's menu is accessible. The rotary knob zooms or scrolls menus. The WheelKey is configurable: without an autopilot, short press toggles panels and long press maximizes the active panel; with an autopilot, short press opens the autopilot controller in standby. A long press on a chart either opens the menu or starts the "cursor assist," configurable. Long press on the instrument bar opens a data chooser.

Touch lock is enabled in System Controls and removed by holding the power key.

MOB: three equivalent triggers (home MOB button, Enter and Exit keys pressed together, a remote or an NMEA 2000 MOB button). The system saves a MOB waypoint, jumps to a zoomed chart centered on the boat, and shows navigation back to the MOB. Further MOBs can be created, but navigation stays on the first.

Alarms (Zeus 3S): five severities by color: red critical, orange important, yellow standard, blue warning, green lite warning. A pop-up (stacking up to three) and a pulsing status bar announce it; the siren is optional. There is "no time-out on a message or the siren." "Close" acknowledges (sound stops, alarm stays listed until cleared); "Disable" turns the alarm off until re-enabled. Active alarms and a history list persist until manually cleared. Alarms and Storage can be PIN-protected.

SailSteer and sailing: the SailSteer panel is a composite of heading, COG, apparent wind, port and starboard laylines, TWA (green on target, blue off by 10 degrees or more, fading between), bearing to waypoint, rudder angle, magnetic variation, tide rate and direction, plus user-configurable data fields. "Sailing" time and distance (DTW-S, TTW-S, ETA-S) account for layline courses, and SailSteer can overlay the chart. The Race panel handles the race timer, start line (ends marked set, stale or invalid), line bias, distance behind line, "What if?" tactical data, and chart overlay. It integrates with B&G H5000, Triton Edge and Hercules processors and PredictWind. Instruments are dashboards of analog, digital and bar gauges with limits.

### 2.4 Device list, sources, settings

Zeus S and SR have Boat network > Devices (configure every internal and external device), Sources (auto or manual), Damping, Device grouping and an NMEA 2000 diagnostic view. Zeus 3S has equivalent controls under Advanced settings; I did not trace its device list in detail.

### 2.5 Night, day and brightness

Both platforms offer a Night mode that "optimizes the color palette and backlight," and preset brightness levels cycled by repeated power key presses. NEON adds light and dark themes (2.1) and, per the dealer blog, explicit light and dark themes in 2.5. Device grouping shares brightness and night mode between screens.

## 3. Garmin, Raymarine, Simrad and Lowrance, Furuno

### 3.1 Garmin GPSMAP (x3, 9000, 8x00) and OneHelm

Source: [GPSMAP owner's manual 16x3, 15x3, 12x3, 9x3, 7x3](https://www8.garmin.com/manuals/webhelp/GUID-3E67C80C-0812-4EEC-BC60-699751B9CF6F/EN-US/GPSMAP_x3_OM_EN-US.pdf) (PDF dated Aug 2026).

- The home screen is "an overlay that provides access to all of the features." It has category tabs along the bottom or side (Charts, Sonar, Radar, Pinned, Combo, SmartMode, Vessel, Gauges), a settings button, a present time, depth or autopilot button, and a close button back to the previous page.
- SmartMode layouts are "geared toward an activity, such as cruising or docking." Selecting one sets a layout on each display in a station (multiple networked displays grouped), and each display can show something different. Combination pages are user-built windows with layouts and overlays. A customization on one display stays on that display; only the layout name and symbol are shared across the station.
- The persistent menu bar has Engage (autopilot), Mark (waypoint), Where To (search), Home, an alerts icon whose color indicates severity, SOS, Overlays and Options. It can auto-collapse and return on swipe up.
- Pressing the power key repeatedly cycles brightness, which the manual calls helpful when the screen is too dark to read. Color Mode is Day, Night or Auto by time of day. Screen Lock is a 6-digit PIN that is asked at power-on and is explicitly not recoverable by Garmin Support.
- Digital switching pages are added automatically when a Garmin Boat Switch is detected, and the user positions, names and removes switches ([Garmin newsroom](https://www.garmin.com/en-US/newsroom/press-release/marine/new-garmin-boat-switch-offers-premium-digital-switching-features-for-more-boaters-than-ever-before/)). Boat Switch controls up to 20 circuits; EmpirBus systems add automation, "modes," custom graphics and keypads ([Garmin blog, 2026-03-24](https://www.garmin.com/en-US/blog/marine/digital-switching-your-one-stop-shop-to-control-all-your-boats-systems/)). The manual's alarm settings include a OneHelm group that sets alarms for connected OneHelm devices.
- Panbo, 2022: Garmin replaced full home screens with a home overlay in software 26.10. The author "miss[es] the dedicated home screen but also appreciate[s] the ease of switching between functions," and complains that settings are buried behind home, then options, then settings ([Panbo](https://panbo.com/garmin-mfds-get-navionics-cartography-and-an-updated-ui/)). Panbo in 2024 says the GPSMAP 9000 UI "has been very consistent for quite a while" ([Panbo](https://panbo.com/garmin-gpsmap-9000-series-high-resolution-and-big-power/)).

### 3.2 Raymarine Axiom and LightHouse 4

Source: [LightHouse 4 Advanced Operation Instructions v4.10.149](https://backend.seatronic.no/media/productattach/l/i/lighthouse_4__v4.10.149__advanced_operation_instructions_81406__rev_26___en____compressed_5.pdf) (PDF dated 2025-11-26).

- Everything starts at the Homescreen, which is split into three swipeable pages. It holds app page icons (full-screen or split-screen with up to four apps), My data (waypoints, routes, tracks, fuel manager, files), the App launcher, Alarm manager, Settings, a status area (GNSS fix, Bluetooth, YachtSense Link, autopilot, UTC offset), user profiles and a hold-to-activate MOB button.
- Two icon sets exist: Classic and Mode icons. Chart app pages have modes (Navigate, Fishing, Racing, Anchor, Weather, MOB, Tides), and the icon changes to show the mode.
- Hardware: touchscreen plus Uni-controller (OK, 8-way directional, rotary), Home, Menu, Back, Waypoint/MOB (short press waypoint, long press MOB), Pilot, Standby, user keys, and on touch-only models a "power swipe area." Power or a swipe opens the Shortcuts page (brightness slider, volume, display mode, touch lock, auto brightness on Axiom 2 with an ambient light sensor).
- Display modes are Day, Night ("red text and icons and dark background colors") and Extra dark (red text and icons, very dark backgrounds). The manual warns that switching from Night back to Day "instantly increases the display brightness to maximum and may compromise your night vision." Shared Brightness groups link brightness across displays.
- Touchlock disables the touchscreen; it can be assigned to a physical user key.
- On networks with several displays, the datamaster's Homescreen is mirrored on all of them, and the datamaster bridges data and holds the Data sources menu. Multiple Data Sources (MDS) auto-selects among depth, speed through water, heading and GPS sources with manual override.
- Alarms: red "Dangerous" (immediate action; audible; persists until acknowledged or condition clears), amber "Warning," blue "Information" (self-dismisses after about 3 seconds, no sound, "not listed in the Alarms Manager"). Red and orange alarms are written to history. The home button can show a red exclamation badge and the Alarms icon shows the count. Alarms display on all networked MFDs.
- App launcher: installed Android APK apps (signed by Raymarine, installed from SD or USB; Play Store apps cannot be installed) and "Interface shortcuts" to HTML UIs of partner hardware over Ethernet. For partners integrated after LightHouse 3.16, the shortcut appears only when the display detects the partner hardware. Raymarine does not support third-party apps.
- The Dashboard app has pages (Engines, Sailing, Race start, Navigation, Rolling road, Fuel, Tanks, Bidata, Single data) that can be hidden or created, and can also host third-party digital switching.

### 3.3 Simrad and Lowrance

Simrad NSX, NSS 4 and NSO 4 run the same NEON system guide as Zeus S and SR (section 2), with Simrad-specific content (fishing, ActiveTarget). Lowrance is expected to move to NEON ([Panbo](https://panbo.com/simrad-yachting-debuts-new-nss-4-delivering-a-sleeker-faster-and-smarter-multifunction-display/)). Older Simrad NSS evo3S and Lowrance HDS Live and Carbon share the Zeus 3S-era OS and web tile mechanism. Panbo notes Navico plans to stop using "NEON" as a public name ([Panbo, 2024-03](https://panbo.com/mibs-2024-simrad-nsx-ultrawide/)). NEON 2.5 covers NSX, NSX Ultrawide, NSS 4 and NSO 4 on the Simrad side.

### 3.4 Furuno TZtouch

I did not study the TZtouch operator UI. What I verified is integration: TZtouch2 and TZtouch3 use "HTML" partner pages on a home page where you "tap the [+] icon to create a new page and confirm that the partner device icon appears," and "a maximum of five (5) third-party systems connect to a single NavNet MFD network" ([Furuno integration PDF](https://www.furunousa.com/-/media/sites/furuno/document_library/technical_info/interfacing_and_installation/interfacing_and_installation/navnet_command_center_integration_with_third_party_devices_via_ethernet.pdf), dated Feb 2025).

## 4. Victron Venus OS GUI v2 and Cerbo GX

Sources: [victronenergy/gui-v2](https://github.com/victronenergy/gui-v2) (HEAD 2026-12-18, latest release v1.4.9 on 2026-12-18), its wiki, and [Venus OS Large](https://www.victronenergy.com/live/venus-os:large). I read the source; I did not run the WASM build (section 11). The code facts come from a clone read by a research helper, and I have not re-read each file myself.

- Pages, in order: Boat (optional, electric drive), Brief, Overview, Levels (optional), Notifications, Settings. Navigation is a swipe view with a bottom nav bar; a "More" button appears on overflow. Overview and Settings drill into a page stack.
- Settings top level: Devices, General, Connectivity, VRM, Advanced (Integrations, System setup, Debug and develop). Display settings: adaptive brightness plus slider, display-off timer (10 seconds to never), dark, light or auto theme, start page and idle timeout. I found no lock screen.
- Notifications: three severities (alarm, warning, info). Tapping a row acknowledges it; there are acknowledge-all and silence buttons, and a history section for inactive items. Info and inactive items auto-acknowledge on leaving the page.
- Controls and Switches are cards in panes opened from the status bar.
- Layouts: 800x480 (GX Touch 50), 1024x600 (GX Touch 70), and a 383-wide portrait mode for phones and tablets via the WASM remote console. Geometry for the 7-inch layout: 48 px touch target, 40 px button height, 56 px status bar, 72 px nav bar. Type scale 12 to 86 px, body 18, 22 and 28, with 108 and 128 px for the main number of its boat page; font Roboto. Colors are semantic JSON tokens (dark and light).
- Remote console: a WASM build served at `http://<gx>/gui-v2/` (and by VRM), data over MQTT, replacing VNC. Query parameters include `colorScheme`, `fullscreen`, `frame`/`noframe`, `mock=<name>` (such as `maximal`), `signalKUrl` and `nodeRedUrl`.
- Extension mechanism: compiled QML plugins packaged as `.gx-app` and installed through the venus-extension-manager. A plugin can add a settings page, a device page, a navigation page at BeforeBoat, BeforeBrief, BeforeOverview, BeforeLevels, BeforeNotifications, BeforeSettings or AfterSettings, or a card in the Controls and Switches panes. A quick-access pane is "not supported yet." The API is documented as unfinished, and installing needs installer-level access. Branding plugins change colors, fonts and logos.
- Signal K on Venus OS Large appears only as a settings page (an enable switch and an "Access Signal K" link to port 3000). There is no embedded Signal K view and no user-defined pages. Node-RED dashboards appear as VRM tiles.
- License: "Victron Energy OS license v1," an MIT-style text. Maturity: "New UI" shipped in Venus OS 3.50; 19 translations.
- MFD app (separate from gui-v2): [venus-html5-app](https://github.com/victronenergy/venus-html5-app), a React SPA over MQTT websockets, MIT, served at `http://venus.local/app/`. Its repo advises testing in old Chrome because MFD browsers are old.

Why it matters: Victron already separates a compact MFD app (HTML5, touch only, read-mostly) from the full GUI, and defines named extension points in navigation. That is the closest existing pattern to what we propose.

## 5. Digital switching and monitoring

| System | Structure | Notes |
|---|---|---|
| CZone Touch 5 and 10 ([Touch 10 guide](https://assets-7484b3de52.cdn.insitecloud.net/7ee4b3d3e9c4950/80-911-0216-00-Installation.pdf)) | Main menu along the bottom: Modes, Control, Monitoring, Settings (Touch 5 shows Modes, Controls, Alarms). | Modes page is one level on purpose: "changing modes is intended to reconfigure the vessel's operation as easily as possible." Builder-configured; one mode per mode group is active; select a mode, then press On to confirm. Examples: Systems On, Day Cruise, Night Cruise, Systems Off. NEON 2.5 adds a CZone app inside the MFD; the Zeus S/SR control bar auto-adds CZone switches when a device is commissioned. |
| Garmin Boat Switch and EmpirBus | Switching pages auto-created; named switches; modes; keypads and a TD 50 companion display; ActiveCaptain app remote. | Press-and-hold dimmers, momentary horn switches, physical-switch backup. Up to 20 circuits (Boat Switch). |
| Maretron N2KView ([manual 6.3.0](https://www.maretron.com/support/manuals/N2KView%20User%20Manual%206.3.0.html)) | User-defined screens as tabs. Alerts screen is always first and cannot be changed. Defaults: Engines, DC, AC, Navigation, Environment, Tanks, Misc. | Alert vocabulary was changed to Acknowledge "to conform to changes in the IMO code on Alarms and Indicators." Can output HTML5 for display on a Garmin 8400. |
| Simarine PICO ([manual v10](https://simarine.net/wp-content/uploads/2026/11/simarine-pico-manual-v10.0-en.pdf)) | 3.5 inch display, up and down buttons switch screens: one per shunt-monitored battery, tanks (four per screen), thermometers, barograph. | Alarm actions: Hide, Snooze (5 or 30 min, output stays active), Dismiss (24 hours). Active alarms alternate on screen. |

Shared pattern: a flat "pages or tabs" model, one level for modes, scenes that need a confirm, and per-circuit toggles with names and icons set by an installer. The one-tap mode (Day Cruise, Night Cruise) is the conceptual cousin of a "mode" in Garmin SmartMode and Zeus SR Cruise, Race and Anchor.

## 6. OpenBridge Design System

Notes by a research helper; facts below were verified against the repo, npm and Storybook (2026-12-20).

- Maker: Ocean Industries Concept Lab at the Oslo School of Architecture and Design (AHO), with SINTEF Ocean and USN named in search results; funders include the Research Council of Norway, EU H2020 SEDNA and Lloyd's Register Foundation. First public release March 2020 ([about](https://www.openbridge.no/about-openbridge)). The about page does not name companies; I could not confirm Kongsberg, Yara or Rolls-Royce.
- Code: [openbridge-webcomponents](https://github.com/Ocean-Industries-Concept-Lab/openbridge-webcomponents), 19 contributors, last commit 2026-12-17, v2.2.0-next.37; npm `@oicl/openbridge-webcomponents` plus React, Vue, Angular and Svelte wrappers, all latest 2.1.1 (2026-11-12). Built on Lit 3. No React Native package found on npm.
- License: AGPL-3.0-only; each version and commit also becomes Apache-2.0 after 180 days; paid Joint Industry Project members get a commercial license sooner.
- Palettes: day, dusk, night, bright, set with `data-obc-theme` on the root element, implemented as CSS custom properties with primitive and semantic layers. The repo's own palette notes label dusk, night and bright "BETA." The night palette (screenshot) is amber text on black, which matches night-vision practice. I did not verify contrast ratios or conformance to IEC 62288.
- Components: top bar, navigation menu, app, command, system and user menus, a Brilliance menu (slider plus Day, Dusk, Bright, Night selector and "Link" toggles), alert button, alert list (five levels, ACK, shelving, counters), instruments (compass, gauges, wind, depth, heading, rudder), forms, keyboards. Ship-bridge and engine oriented; no AIS symbols or chart canvas found.
- Sizes: classes regular, medium, large, xl; example tokens: app button touch target 72 to 144 px, alert button 56 to 112 px. The regular scale is dense and desktop-like. Type is Noto Sans.
- IA guidance: top bar with hamburger, breadcrumb, inline alert banner with ACK, bell counter and mute, brilliance icon, user, app grid and clock; left nav menu with Apps, Alerts and Dimming.
- Assessment (inference): active and well supported, but a reference more than a foundation for us. Borrow the four-palette switch, the brilliance control as a top-level function, the alert list with ACK and shelve, and size classes. Concerns: AGPL for a plugin ecosystem where third parties might ship closed code; dense defaults; industrial look; no leisure-specific pieces; unmeasured bundle size (npm tarball 67 MB unpacked, tree-shaken size not measured).

## 7. Third-party web apps on MFDs

| Maker | Discovery | Content and constraints | Partner restrictions | Source |
|---|---|---|---|---|
| Navico (B&G, Simrad, Lowrance) | UDP multicast JSON to 239.2.1.1, port 2053, repeated every 10 seconds. The `IP` field must equal the socket's source IP. Wired Ethernet expected. | Browser panel opens the announced URL. Chromium 69 on Zeus 3S 9, 12, 16, Zeus 3 12 and NSS evo3S 12. Keyboard does not work. The MFD appends query parameters such as `mfd_name`, `mfd_model_detail`, `lang`, `mode=day` and `brand`. | No partner approval needed for the tile; any device can multicast. | [Signal K server source](https://github.com/SignalK/signalk-server) (`src/interfaces/mfd_webapp.ts`), [signalk-navico-embedder](https://github.com/lukeescude/signalk-navico-embedder), [signalk-mfd-plugin](https://github.com/htool/signalk-mfd-plugin) |
| Garmin OneHelm | mDNS service `_garmin-mrn-html._tcp` with TXT `path=/config.json`; the MFD fetches JSON with `id`, `path`, `title`, `icon`. The MFD also sends SSDP `upnp:rootdevice` queries every 5 seconds; the UPnP descriptor's UDN must match the JSON `id`. | Browser engine and screen resolutions unknown. The server must not require login for `config.json` and the icon. | Not documented. Victron lists GPSMAP 8400, 8600, and 722, 922 and 1222 Plus as supported. | [Victron community thread](https://communityarchive.victronenergy.com/questions/118708/garmin-onehelm-details.html) (reverse engineered, 2022), [Cerbo manual](https://www.victronenergy.com/media/pg/Cerbo_GX/en/marine-mfd-integration-by-app.html) |
| Raymarine Axiom | "Interface shortcuts" to partner HTML UIs, shown on the Homescreen or App launcher. The discovery protocol is not documented in anything I read. | Over Ethernet; the Axiom runs a DHCP server. LightHouse 3.11 or newer (Victron). Browser engine unknown. | Partner integrations only; Android APKs must be signed by Raymarine. | [LightHouse 4 manual](https://backend.seatronic.no/media/productattach/l/i/lighthouse_4__v4.10.149__advanced_operation_instructions_81406__rev_26___en____compressed_5.pdf) chapter 38, Cerbo manual |
| Furuno TZtouch2, 3, XL, E, TZMAP | Partner device on a manufacturer-designated static IP (for example 172.31.201.12 for Victron) in the 172.31.201.xxx range. | HTML5 built-in web server on the partner device. Maximum five partner systems per network. | Partner list; consult each manufacturer. Not all models support all partners. | Furuno integration PDF (section 3) |

Navico specifics: the Signal K server already advertises a built-in "Signal K" tile on the Navico multicast address every 10 seconds, with an icon at `/signalk-logo-transparent.png`, `BrowserPanel.Enable: true` and a Home menu entry. With SSL enabled the HTTP port only redirects, and an MFD cannot install a local certificate authority, so the server has an `httpAlongsideSsl` option that keeps plain HTTP and points the tile at it ([docs/security.md](https://github.com/SignalK/signalk-server)). Some MFDs on Wi-Fi ignore the multicast announcement but accept a subnet broadcast (confirmed on Zeus3S, issue dated Oct 2026, fixed in the embedder plugin 1.7.0). A Cerbo announcing its tile over a link-local 169.254 address fails for Wi-Fi clients ([Victron community, 2026-10-16](https://community.victronenergy.com/t/cerbo-mfd-tile-missing-on-b-g-zeus3s-over-wifi/64041)).

Embedder results: the plugin must patch HTML, JS and CSS to run on the old Chromium. Signal K Admin works but is "extremely slow," KIP loads but does not see the auth token, and Freeboard does not load. Victron's installation guide states the Navico app is touch only (no WheelKey or arrow keys) and that NSX and Zeus S "use a different browser. Not all features are currently supported."

Which displays could show our UI today:

| Display | Status | Basis |
|---|---|---|
| B&G Zeus 3S, Zeus3, Simrad NSS evo3S | Yes, with an old-browser build (Chromium 69), touch only, no text input | Verified by the embedder's hardware table |
| Lowrance HDS Live, Carbon, Pro; Simrad NSO evo3 | Probably | Victron lists them compatible with the same tile mechanism; browser not verified |
| B&G Zeus S, SR, SRX; Simrad NSX, NSS 4, NSO 4 | Unknown | Victron says "different browser"; I found no verified Signal K tile report |
| Garmin GPSMAP 8400, 8600, x2 Plus | Probably, with `config.json` and mDNS and SSDP | Victron compatibility list; engine unknown |
| Raymarine Axiom (LightHouse 3.11 or newer) | Unclear | Partner mechanism exists; Victron works, but discovery is undocumented in sources I read |
| Furuno TZtouch2 and 3 | Possible only on a 172.31.201.xxx address | Partner-style; not tested by anyone I found |

Inference: a "helm profile" of our UI needs an ES2017-era build, no dependence on text input, no hover, large targets and polling-tolerant data. Chromium 69 lacks optional chaining, nullish coalescing and several CSS features, and constructable stylesheets (Chrome 73); a transpile step and Lit's fallback are needed. Treat this as a hypothesis to test on real hardware.

## 8. Ergonomics with primary sources

Applicability: the IMO and IEC documents below govern ships. They do not bind leisure craft, so I use them as a reference for alert behavior and palette rules.

| Standard | Applies to | Used here as |
|---|---|---|
| IMO MSC.302(87) Bridge Alert Management | Bridge systems on ships covered by IMO instruments | Alert model reference |
| IMO A.1204(34) Code on Alerts and Indicators, 2025 (adopted 2025-12-03; "REVOKES resolution A.1021(26)") | Shipboard alerts and indicators | Indicator colors reference |
| IMO MSC.191(79) as amended by MSC.466(101) | "All displays on the bridge of a ship" | Night and color reference |
| IEC 62288 (2021 edition) | Shipborne navigational displays; supports MSC.191 and MSC.302 | Brightness and presentation reference |

Alert model (MSC.302(87), sections 6 and 7; source text read directly):

- Four priorities: emergency alarms, alarms, warnings, cautions. Emergency alarms mean "immediate danger to human life or to the ship."
- Unacknowledged alarms and warnings are indicated flashing and with an audible signal; acknowledged ones are steady. An unacknowledged alarm's audible signal that was silenced starts again after 30 seconds. A warning is momentary audible. Alarm and warning sounds must not be mistakable for each other.
- A caution is steady, needs no acknowledgement and clears automatically.
- An unacknowledged warning repeats or becomes an alarm within at most 5 minutes (user selectable, not more than 5).
- Aggregated alerts cannot be acknowledged as a group; "It should only be possible to acknowledge alarms and warnings individually." An alert history lists when alerts were raised and acknowledged.
- Colors are not in MSC.302. MSC.191(79) section 5.7 and 5.5.2 say red is used for alarm-related information, with a table: alarm unacknowledged is red flashing, acknowledged is red, important indications are yellow, normal is optionally green ([MSC.191(79) text](https://www.rise.odessa.ua/texts/MSC191_79e.php3)).

Night vision: MSC.191(79) 5.3.2 requires colors and brightness to "take into account the light conditions of daylight, dusk and night" and to support night viewing with "light foreground information on a dark non-reflecting background"; 5.2.1 says readability should consider "the night vision of the officer of the watch." IEC 62288:2022 text says the range of brightness control "shall permit the display to be legible under all ambient light conditions" and users must be able to reset to a default ([BSI sample](https://www.normsplash.com/Samples/BSI/144893416/BS-EN-IEC-62288-2022-en-2.pdf)). The standards do not mandate "red"; red-on-black and amber-on-black palettes are an industry convention (Raymarine Night and Extra dark, OpenBridge night). The US National Park Service says "a dim red light is best" because even red light contains other wavelengths, and a bright red can still bleach rhodopsin ([NPS](https://www.nps.gov/articles/dark-adaptation-of-the-human-eye-and-the-value-of-red-flashlights.htm)); NASA JPL's observing guide says dim red "is the least damaging but even that causes considerable decrease in acuity" ([JPL](https://nightsky.jpl.nasa.gov/documents/837/TTKReadyObserve1.pdf)). The "20 to 30 minutes" full dark adaptation figure comes from a vendor blog, so treat it as widely quoted and unverified. A real tension: IMO wants red for alarms, while night vision prefers dim, long-wavelength light everywhere. A night palette therefore needs alarm differentiation by shape, motion and position, not by hue alone.

Touch targets: no marine-specific minimum found in primary standards. General references: WCAG 2.2 SC 2.5.8 requires 24 by 24 CSS px at level AA (with a spacing exception) and SC 2.5.5 recommends 44 by 44 ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)); Apple's guidelines say "at least 44x44 pt" ([Apple HIG](https://developer.apple.com/design/human-interface-guidelines/buttons.md)); Material 3 says 48 by 48 dp ([Material](https://m3.material.io/foundations/designing/structure)). Marine data points: Victron's 7 inch GUI uses a 48 px touch target; OpenBridge's enhanced app button targets run 72 to 144 px. A 2024 study of mouse, trackball, touchscreen and Leap Motion under ship vibration found "vibration condition significantly reduced task performance" and that target size mattered for some tasks ([Applied Ergonomics 2024](https://www.sciencedirect.com/science/article/pii/S0169814124000416)); I could read only the abstract. A 2012 study ran direct gesture interaction on a motion platform simulating rough sea ([Int. J. Human-Computer Studies](https://www.sciencedirect.com/science/article/abs/pii/S1071581912001000)).

Glove and wet use: only anecdotes (section 9). Viewing distance: MSC.191(79) 5.2.2 says font size "should be appropriate for the viewing distance from user positions" and gives no number. Glare: marketing claims only (SolarMAX IPS on Zeus SR); nothing measured by a third party was found.

## 9. What users say

Anecdote means one or two posts. Pattern means multiple independent sources over time.

| Finding | Strength | Sources |
|---|---|---|
| Capacitive touchscreens misbehave with spray, rain or fog; users reach for touch lock and physical controls | Pattern: several independent Cruisers Forum threads from 2019 onward, plus Panbo on dry fingers and rotary knobs. Counter-anecdotes exist (Simrad and Garmin users with no problems). | [Cruisers Forum 2019](https://www.cruisersforum.com/forums/f13/touch-screen-experiences-218587.html), [Cruisers Forum Axiom Pro](https://www.cruisersforum.com/forums/f121/touch-screen-chartplotter-256535.html), [Panbo on TZ Touch 2](https://panbo.com/furuno-navnet-tz-touch-2-first-impressions-on-the-water/) |
| Salt on the screen breaks sliding gestures, "most notoriously for adjusting brightness" | Anecdote (one detailed post) but consistent with spray behavior | [Cruisers Forum page 2](https://www.cruisersforum.com/forums/f121/touch-screen-chartplotter-256535-2.html) |
| Hybrid touch plus knob preferred by those sailing in weather | Pattern in forums; contradicted by Simrad's research that few boaters use hardware only | Cruisers Forum threads, [Panbo NSS 4](https://panbo.com/simrad-nss-4-preliminary-on-the-water-testing/) |
| New Navico generation is slow to redraw charts, with sluggish menus | Pattern: Sailing Anarchy threads in 2023, 2024 and 2026; Panbo calls NSX "a bit sluggish" and NSS 4 smooth | [Sailing Anarchy Zeus S 1.9.211](https://forums.sailinganarchy.com/threads/the-claims-and-facts-about-zeus-s-software-update-1-9-211.247974/), [2.5 bug report](https://forums.sailinganarchy.com/threads/zeus-s-family-2-5-upgrade-initial-bug-report.257575/) |
| Sailors want more customization and diagnostics on Zeus S and SR | Pattern among sailors on one forum; not representative of all buyers | [Sailing Anarchy Zeus SR](https://forums.sailinganarchy.com/threads/b-g-zeus-sr.249865/) |
| MOB and active-waypoint messages from non-B&G devices ignored by Zeus S | Pattern on that forum (2023 to 2026) | [Sailing Anarchy](https://forums.sailinganarchy.com/threads/b-g-zeus-s.240846/page-2) |
| Garmin's overlay home is liked; settings are hard to find | Panbo author's opinion (2022) | [Panbo](https://panbo.com/garmin-mfds-get-navionics-cartography-and-an-updated-ui/) |
| Raymarine UI usability rated "excellent" | Anecdote (Panbo forum, 2018) | [Panbo forum](https://panbo.com/marineelectronicsforum/projects/choosing-a-chart-plotter-radar/) |

Gaps: I did not find large-sample usability data, and I did not get to The Hull Truth. Sentiment is skewed toward sailors on Sailing Anarchy and Cruisers Forum.

## 10. Synthesis

### 10.1 Conventions shared by at least three makers

| Convention | Navico | Garmin | Raymarine | Furuno | Victron |
|---|---|---|---|---|---|
| Home button opens a grid of apps | Yes | Yes (overlay) | Yes (three pages) | Yes ([+] to add pages) | Nav bar |
| Full-screen apps plus saved split layouts | Custom app groups, favorites | Combos, SmartMode | App pages, up to 4 apps | Pages | Not applicable |
| Pin or favorite for quick access | Pinned in activity bar | Pinned category | Homescreen pages | Home pages | Page order |
| Long-press for context, edit or close | Yes | Yes | Yes | Not verified | Not applicable |
| Quick panel for brightness, night mode, standby | Swipe down or power key | Power key cycles; Color Mode | Shortcuts page (power) | Not verified | Brightness in settings |
| Day and night modes | Night mode | Day, Night, Auto | Day, Night, Extra dark | Not verified | Dark, light, auto |
| One-action MOB | Quick access, home, keys | SOS button | Long-press hardware key or home | Not verified | Not applicable |
| Waypoint drop in one tap | Activity bar button | Mark | Hardware key | Not verified | Not applicable |
| Severity-coded alarms that persist until acknowledged | Yes | Icon color by severity | Red, amber, blue | Not verified | Alarm, warning, info |
| Alarm history list | Yes (since power-on) | Not verified | Yes (red and orange) | Not verified | Yes |
| Alert badge on the home control | Yes | Yes (icon changes) | Yes | Not verified | Notifications page |
| Multi-display sync of brightness or home | Device grouping | Station | Shared Brightness, datamaster | Not verified | Not applicable |
| Automatic source selection with manual override | Sources | Source selection | MDS and Data sources | Not verified | Not applicable |
| PIN protection | Yes | Yes | Profiles | Not verified | Not verified |
| Partner device UIs as web tiles over Ethernet | Yes | Yes (OneHelm) | Yes (interface shortcuts) | Yes | Publisher |

"Not verified" means I did not find it in the sources read, not that it is absent.

### 10.2 Where a boat's UI can go further

- Settings and diagnostics can be easier to reach (Garmin's settings path; one sailor's wish for diagnostics in NEON). An installer role helps here.
- Alert history is ephemeral or partial (Navico clears at power-on; Raymarine omits information notifications). A persistent, filterable log with who acknowledged it costs little.
- Touch fails when wet and the answer is a lock that disables everything. Provide a quick lock that stays reachable by one large control and never blocks alarms.
- Integration is partner-gated (signed APKs, partner lists, five-system limit). Open plugins with a documented API are the opposite stance.
- Night to day switches are abrupt (Raymarine's own manual warns). Fade palettes and confirm large jumps.
- Each maker's grid, modes and naming differ; three home models in one family (Zeus 3S, NEON 2.1, NEON 2.5).
- Performance: sailors report lag on the newest generation. A thin UI with fixed layouts and no animation on helm profiles should beat this.
- Alarm severity names are inconsistent (Navico has five colors on Zeus 3S and three types on NEON).

### 10.3 Recommendations

Each recommendation is tied to evidence above and tagged with the form factor it applies to.

1. Persistent shell controls on every form factor (helm, tablet, phone). Keep alerts badge, MOB, brightness and palette in one edge-anchored control the shell owns and plugin apps cannot cover. Navico (swipe-down quick access, home badge), Raymarine (Shortcuts page) and Garmin (menu bar with SOS and alerts icon) all do this.
2. Navigation to any page in two taps or fewer (helm, tablet). Home grid plus a pinned bar with recent apps; long-press to pin, close or edit. Shared by Navico, Garmin and Raymarine. Put Settings on the home screen's first level, not behind Options (Panbo's Garmin complaint).
3. Phone gets bottom navigation with five or fewer items and a single column (phone). Victron's portrait layout (Brief, Overview, Levels, Notifications, Settings) and its "More" overflow show the pattern in a boat context. Phone is a remote and alert receiver; no split screens.
4. Saved layouts and "modes" for helm and tablet. Let installers define layouts (cruise, race, anchor, dock) and crew pick one with one tap. Evidence: Garmin SmartMode, Raymarine Mode icons, Zeus SR Cruise, Race and Anchor, CZone Modes (one level, confirm). Allow the same widget twice, as NEON does.
5. Alert model following MSC.302 behavior (all form factors). Four levels (caution, warning, alarm, emergency), flashing and audible until acknowledged, steady after, warnings escalate to alarms in at most five minutes unless user-set, acknowledge individually not in bulk, a history with raised and acknowledged times, snooze durations as Simarine does. Sync acknowledgement across all connected displays (Raymarine shows alarms on all networked MFDs). Reference only; leisure craft are not bound by it.
6. Four palettes with a one-attribute switch (helm, tablet). Day, dusk, night and bright, following OpenBridge's structure. Night uses amber or dim red on true black. Distinguish alarms by shape, motion and position, not color alone, because the IMO red-alarm rule conflicts with night vision. Fade transitions and confirm any jump from night to day. Honor `mode=day` or `night` passed by Navico tiles.
7. Brightness and palette shared between displays (helm, tablet). Navico device grouping and Raymarine Shared Brightness show users expect one control for all screens. Use sensor-based auto where hardware has one, time or sun position otherwise.
8. Targets of at least 56 px at the helm, with 64 to 72 px for controls used underway; 48 px on tablets and phones (helm, tablet, phone). Inference from Material and Apple minimums (44 to 48), Victron 48 px on a 7 inch display, OpenBridge enhanced sizes (72 to 144 px) and the vibration study. Avoid sliders and drags as the only way to do anything; salt breaks them (Cruisers Forum). Use steppers for brightness.
9. Touch lock that is one large control and never silences alarms (helm). Navico unlocks the screen for alarms and warnings; Raymarine lets users assign touchlock to a key. Provide keyboard and rotary navigation (focus order) for hosts that have them, since wet screens are a pattern, not an anecdote.
10. Separate roles (all). Installer area (devices, sources, damping, plugins, diagnostics) behind a PIN or role, crew area clean. Navico has PIN and Raymarine has profiles. Sources should be auto with manual override per data type and per display damping, as in Navico and Raymarine MDS.
11. Plugin extension points shaped like Victron's (all). Navigation page with named insert positions, settings page, device page, card in a Controls pane, plus a floating or docked controller panel like Navico's control bar. Add the Raymarine idea that an app appears only when its hardware is detected. Require plugins to register alert categories with the shell.
12. A helm profile for MFD browsers (helm). Ship a build that works in Chromium 69 with no text input and rely on Signal K's built-in Navico tile advertisement (and add Garmin mDNS and SSDP discovery later). Keep a first-class path for dedicated helm hardware, since newer NEON displays are unverified and slow. Test on a Zeus 3S before promising anything.

## 11. What I could not verify

- NEON 2.5 UI: only a dealer blog; no manual. Release date conflicts between that blog (Nov 2026) and a forum post (June 2026).
- Zeus SR Cruise, Race and Anchor modes: marketing page only; not in the 2.1 system guide.
- How Zeus S and SR "water mode" is entered.
- Browser engine and version on NEON displays, Garmin, Raymarine and Furuno. Only Chromium 69 on Zeus 3S, Zeus3 and NSS evo3S is verified.
- Raymarine's discovery protocol for HTML partners; Victron's own announcement code on the GX; Garmin partner restrictions; Navico icon format and size.
- Victron GUI v2 screenshots. The only runnable demo is a WASM release (v1.4.9), and no hosted public demo exists (the GitHub Pages URL returned 404). I downloaded the release but did not run it because it is third-party code. If you want screenshots, run it locally in a browser sandbox with `?mock=maximal&colorScheme=dark&noframe`.
- Contrast ratios and IEC 62288 compliance of OpenBridge palettes; bundle size.
- Furuno TZtouch UI; Garmin device list and sources UI beyond GPS source selection; Zeus 3S Advanced settings tree.
- Any measured marine touch target size, glove performance, viewing distance, or glare data from a third party.
- The Hull Truth: not searched.
- The IEC 62288 text itself (paywalled); only the BSI sample and the IEC catalog entry.
- That leisure craft fall outside these IMO instruments is general knowledge, not checked against a document here.

## 12. Image credits

All Navico, Garmin and Raymarine images are pages rendered from manufacturers' public manuals at 90 to 110 dpi and kept as research references; do not publish them. "p." is the PDF page.

| File | Source |
|---|---|
| zeus-sr-front-controls-06.png | [System Guide NSS 4, Zeus SR, NSX, Zeus S v2.1](https://productimageserver.com/literature/ownersManual/107358OM.pdf) p.6, Navico Group |
| zeus-quick-access-11.png, zeus-quick-access-12.png | Same PDF, p.11 and p.12 |
| zeus-home-activity-14.png, zeus-home-activity-15.png | Same PDF, p.14 (home screen) and p.15 (activity bar) |
| zeus-pin-apps-17.png, zeus-custom-app-groups-18.png | Same PDF, p.17 and p.18 |
| zeus-controllers-20.png | Same PDF, p.20 |
| zeus-alerts-22.png, zeus-alerts-23.png, zeus-alert-rules-24.png | Same PDF, p.22 to 24 |
| zeus3s-013.png (front controls), zeus3s-014.png (home page), zeus3s-016.png (application pages), zeus3s-019.png (system controls), zeus3s-052.png (SailSteer), zeus3s-142.png (alarms) | [Zeus 3S Operator Manual 25.2](https://cozicotyxmabvebwegjc.supabase.co/storage/v1/object/public/product-downloads/zeus3s/zeus-s-operator-manual-cf26a2.pdf) (hosted mirror of the bandg.com manual), PDF pages 13, 14, 16, 19, 52, 142 |
| garmin-gpsmap-x3-home-019.png | [GPSMAP Owner's Manual x3](https://www8.garmin.com/manuals/webhelp/GUID-3E67C80C-0812-4EEC-BC60-699751B9CF6F/EN-US/GPSMAP_x3_OM_EN-US.pdf) p.19, Garmin |
| raymarine-lh4-homescreen-111.png, raymarine-lh4-homescreen-112.png | [LightHouse 4 v4.10.149](https://backend.seatronic.no/media/productattach/l/i/lighthouse_4__v4.10.149__advanced_operation_instructions_81406__rev_26___en____compressed_5.pdf) p.111 and 112, Raymarine |
| openbridge-*.png (27 files: topbar, alertlist, alertdetails, compass, navmenu, brilliance, appmenu, speedgauge, gaugeradial; day, dusk, night and bright where noted; helm and phone sizes) | Storybook canvases at `https://openbridge-storybook.web.app/iframe.html?id=<story>`, OpenBridge / Ocean Industries Concept Lab, AGPL-3.0 (Apache-2.0 after 180 days) |

The openbridge-topbar-phone-day image shows an unresponsive top bar variant, not the phone layout.
