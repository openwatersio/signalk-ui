# Docs

- [Philosophy](philosophy.md): what this UI is for, and what plugins and interfaces each do
- [Structure](structure.md): the sections, their names and where each thing goes
- [Design guidelines](design/README.md): the rules a screen is checked against
- [Contributing](../CONTRIBUTING.md): the process for building and contributing to this project
- [Roadmap](ROADMAP.md): the stages, what is done and what comes next
- [Performance](performance.md): what the project holds to, how a page's cost is measured, what the pages cost and what costs more than it should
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

## Proposals

- [UI host](proposals/ui-host.md): what an app that shows plugins does for them, and how a plugin says what it has. Whether widgets are declared in `plotterExtensions` is open and undecided
- [Editing a dashboard's widgets in the apps](proposals/native-widget-editing.md): how the iOS and Android apps would add, move, resize and set up widgets, with four choices to make

## Native apps

- [Plan](native/PLAN.md): what gets built, in what order, and how the apps stay in step with the web. The first slice of both is built: servers, signing in, Home, Data and the first alerts
- [Design system](native/design-system.md): how each part of the web UI's design becomes native on each platform
- [Releasing to testers](native/releasing.md): the nightly builds on TestFlight and Google Play, and how to set them up
- [Running iOS jobs on our own Mac](native/ci-mac.md): how a Mac of ours takes iOS tests and uploads, and how to set it up, stop it and remove it
- [Web patterns that don't suit native](native/web-patterns.md): what the web could change so that all three fit

## Research

[Research](research/README.md) is a library of notes by subject, each with the question it answers and the date of its evidence.
