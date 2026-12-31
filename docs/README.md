# Docs

- [Philosophy](philosophy.md): what this UI is for, and what plugins and interfaces each do
- [Structure](structure.md): the sections, their names and where each thing goes
- [Design guidelines](design/README.md): the rules a screen is checked against
- [Contributing](../CONTRIBUTING.md): the process for building and contributing to this project
- [Roadmap](ROADMAP.md): the stages, what is done and what comes next
- [Server issues](server-issues.md): what this UI runs into in Signal K server, with the evidence for each

## Features

- [Home](features/home.md): the boat's apps and widgets, on dashboards people arrange
- [Plugins](features/plugins.md): one page for each, and how people find one among hundreds
- [Colors](features/colors.md): how the UI chooses between light, dark and night
- [Data](features/data.md): browsing what the boat reports, alarm limits, and pausing
- [Notifications](features/notifications.md): one place for everything on the boat that needs the crew's attention
- [Settings](features/settings.md): what is where, and finding a single setting
- [Signing in](features/signing-in.md): requesting an account, and what happens when a sign-in ends

## Specs

- [Home](specs/home.md): apps, the header, the background, dashboards, eleven kinds of widget, apps shown in place on a dashboard, and the dashboards a boat starts with are built. Placing things freely is not
- [The main menu](specs/navigation.md): dashboards in the menu, Notifications and its tab on a phone, the bar over an open app, and Settings for everyone. Built on the web
- [Widgets](specs/widgets.md): how widgets work, in one place: the format, values, units and alarm colors, layout, controls, the web and the apps, plugins, and what is open. Built in part
- [Settings pages as files](specs/settings-forms.md): the format that seven pages of settings are written in, for the web and both apps to read. Built on the web
- [Notifications](specs/notifications.md): the page is [built](features/notifications.md). This is the design, with what comes next, such as reaching a phone that is asleep

## Native apps

- [Plan](native/PLAN.md): what gets built, in what order, and how the apps stay in step with the web. The first slice of both is built: servers, signing in, Home, Data and the first alerts
- [Design system](native/design-system.md): how each part of the web UI's design becomes native on each platform
- [Releasing to testers](native/releasing.md): the nightly builds on TestFlight and Google Play, and how to set them up
- [Running iOS jobs on our own Mac](native/ci-mac.md): how a Mac of ours takes iOS tests and uploads, and how to set it up, stop it and remove it
- [Web patterns that don't suit native](native/web-patterns.md): what the web could change so that all three fit

## Research

- [Signal K's admin UI](research/01-admin-ui.md): every page, and what a new UI can add
- [Signal K UI ecosystem](research/02-signalk-ui-ecosystem.md): KIP, Skip, Freeboard-SK, App Dock and the app store
- [Platform constraints](research/03-platform-constraints.md): what a plugin can do on a released server
- [Comparable platforms](research/04-comparable-platforms.md): Home Assistant and others
- [Marine displays](research/05-marine-displays.md): Navico, Garmin, Raymarine, Victron and OpenBridge
- [Widgets](research/06-widgets.md): how other apps and platforms define them
- [Notifications](research/07-notifications.md): what Signal K does with them, and how ships, aircraft and hospitals do
- [App stores](research/08-app-stores.md): how they present what they have, and what our catalog holds
- [Design systems](research/09-design-systems.md): the comparison behind how it looks
- [Plugin settings screens](research/10-plugin-settings-screens.md): why plugins write their own, and what a declared form would need
- [Gauge ranges](research/11-gauge-ranges.md): where each default range comes from, and which values have no honest one
- [Widget platforms](research/12-widget-platforms.md): how Home Assistant, Grafana and others build their widgets, and which reach native apps
- [Disconnected clients](research/13-disconnected-clients.md): what happens when Signal K can't be reached, here and in other apps, with a proposal for one set of rules
- [Widget layouts](research/14-widget-layouts.md): how a widget could be put together from parts, with a compass as the first one built that way
- [Dashboard templates](research/15-dashboard-templates.md): what the makers of marine displays ship, and a ready-made dashboard for each of 15 situations
- [Typefaces](research/16-typefaces.md): the fonts compared for widgets, the one chosen, and a page that shows them side by side
- [One Settings](research/17-settings-and-plugin-config.md): reaching plugins from Settings, where a preference belongs, and server settings described by a schema
- [Settings pages as schemas](research/18-settings-as-schemas.md): which pages the web and native apps can draw from one file, why the others can't, and what would have to change
- [Plugin settings survey](research/19-plugin-settings-survey.md): the settings of the 100 most used plugins through the form, and what it got wrong
- [Widget type and spacing](research/20-widget-type-and-spacing.md): how a widget's numbers and words are sized, spaced and lined up, what instruments do, and proposed rules with pictures
