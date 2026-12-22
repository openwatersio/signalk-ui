# Docs

Each kind of document has its own folder, so it's clear what is built, what is proposed and what is background.

| Folder | What's in it | How to read it |
| --- | --- | --- |
| [features](features) | How something built works, and why | True of the UI today |
| [specs](specs) | What something should do | The design to build to. Each says at the top how much is built |
| [plans](plans) | What gets built, and in what order | Where things stand and what's next |
| [research](research) | What we found out before deciding | A snapshot from its date. It isn't a decision, and isn't kept up to date |

What the UI does, with pictures, is in the [README](../README.md#features).

## Features

- [Adding an add-on](features/adding-add-ons.md): how people find one among hundreds
- [How it looks](features/look.md): the look, the design system and why

## Specs

- [Where things live](specs/structure.md): the sections, their names and where each thing goes. Mostly built
- [Home](specs/home.md): apps, the header and background are built. Widgets and pages are not
- [Widgets](specs/widgets.md): the format for widgets. A draft
- [Notifications](specs/notifications.md): the first stage is built. Sound and escalation are not

## Plans

- [Roadmap](plans/roadmap.md): the stages, what is done and what comes next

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

## Signal K server

[Server issues](server-issues.md) lists what this UI runs into in Signal K server, each meant to become an issue or pull request there.
