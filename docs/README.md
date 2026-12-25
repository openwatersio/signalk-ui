# Docs

The core docs, which guide everything in the UI, are in this folder:

- [Philosophy](philosophy.md): what this UI is for, and what plugins and interfaces each do
- [What a plugin shouldn't have to build](plugins.md): the jobs every plugin shares, which belong to the interface
- [Where things live](structure.md): the sections, their names and where each thing goes
- [How it looks](look.md): the look, the design system and why
- [Design guidelines](design/README.md): the rules a screen is checked against, with a page each for the [web](design/web.md), [iOS](design/ios.md) and [Android](design/android.md)
- [Server issues](server-issues.md): what this UI runs into in Signal K server, each meant to become an issue or pull request there

The rest have a folder for each kind, so it's clear what is built, what is proposed and what is background.

| Folder | What's in it | How to read it |
| --- | --- | --- |
| [design](design) | What a screen has to get right, shared and on each platform | The rules to check a screen against |
| [features](features) | How something built works, and why | True of the UI today |
| [specs](specs) | What something should do | The design to build to. Each says at the top how much is built |
| [plans](plans) | What gets built, and in what order | Where things stand and what's next |
| [native](native) | The iOS and Android apps | The plan, and how the design becomes native |
| [research](research) | What we found out before deciding | A snapshot from its date. It isn't a decision, and isn't kept up to date |

What the UI is for is in the [README](../README.md). What each part of it does, with pictures, is under [Features](#features).

## Features

- [Home](features/home.md): the boat's apps and widgets, on pages people arrange
- [Add-ons](features/add-ons.md): one page for each, and how people find one among hundreds
- [Colors](features/colors.md): how the UI chooses between light, dark and night
- [Data](features/data.md): browsing what the boat reports, alarm limits, and pausing
- [Notifications](features/notifications.md): one place for everything on the boat that needs the crew's attention
- [Settings](features/settings.md): what is where, and finding a single setting

## Specs

- [Home](specs/home.md): apps, the header, the background, pages and nine kinds of widget are built. Placing things freely, app frames and pages that come pre-installed are not
- [Widgets](specs/widgets.md): the format for widgets, for us, add-ons and people. A draft
- [Notifications](specs/notifications.md): the page is [built](features/notifications.md). This is the design, with what comes next, such as taking over the screen

## Plans

- [Roadmap](plans/roadmap.md): the stages, what is done and what comes next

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
