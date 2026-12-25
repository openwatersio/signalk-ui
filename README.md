# Signal K UI

Signal K connects a boat's instruments to each other. Signal K UI connects them to the people aboard. It is:

- **An interface for the whole boat,** on a phone, a tablet or a computer, in a browser or a native app. The crew gets dashboards, widgets and notifications, and whoever looks after the server can set it up here instead of in the admin UI that comes with [Signal K](https://signalk.org).
- **A design system** that the web and native apps share: [colors and shapes](design), and [guidelines](docs/design/README.md) for how a screen should work on a boat.
- **An opinion** about how Signal K should reach people, and what plugins should and shouldn't have to build. That is the [philosophy](#philosophy).

**This is an alpha.** The web UI [installs](#install) as a plugin, needs no changes to the server, and is tested against Signal K server 2.38. The stock admin UI stays where it is, and a few jobs still need it, such as setting up Bluetooth sensors and changing NMEA 2000 instances. The [roadmap](docs/plans/roadmap.md#where-it-stands) says what is built and what isn't, compared with the stock UI [row by row](docs/plans/roadmap.md#parity).

## Phone, tablet and desktop

Every page is laid out for a phone first, with controls sized for a finger. A larger screen shows more at once.

| Phone                                                                                       | Tablet                                                                                    | Desktop                                                                                     |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/width-phone.png" alt="Adding an add-on, on a phone" width="150"> | <img src="docs/screenshots/width-tablet.png" alt="The same page on a tablet" width="265"> | <img src="docs/screenshots/width-desktop.png" alt="The same page on a desktop" width="420"> |

There are native apps for [iOS](ios) and [Android](android) too, built from the same design. They are early and do less than the web UI, and neither is in an app store yet. You can [try the iOS app](#on-an-iphone-or-ipad) through TestFlight. What each can do is listed for [iOS](ios/parity.md) and [Android](android/parity.md).

## Light, dark and night

The colors [follow the boat](docs/features/colors.md): light by day, dark at night, and red at night underway to protect night vision. You can also pick one and keep it.

| Light                                                                                | Dark                                                                               | Night                                                                                    |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/colors-light.png" alt="Home in light colors" width="275"> | <img src="docs/screenshots/colors-dark.png" alt="Home in dark colors" width="275"> | <img src="docs/screenshots/colors-night.png" alt="Home in red night colors" width="275"> |

## In place of the admin UI

- **[Data](docs/features/data.md):** the stock Data Browser is a table of Signal K paths. Here you browse data the way you browse settings on a phone, with names in plain words and values in the units you chose.
- **[Add-ons](docs/features/add-ons.md):** you install an add-on, set it up, turn it on and read its log on one page. In the stock admin UI those jobs are spread over several.
- **[Settings](docs/features/settings.md):** settings are grouped by what you want to change, not by how the server is built. Search takes you to the exact one.

| Data                                                                                                                                           | An add-on                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/data.png" alt="The boat's wind values in Data, with one value's settings and alarm limits beside them" width="410"> | <img src="docs/screenshots/addon.png" alt="An add-on's page, with its settings" width="410"> |

## Beyond the admin UI

### Dashboards and widgets

[Home](docs/features/home.md) is a set of pages you arrange yourself, with widgets and apps side by side. Ready-made pages find the batteries, tanks and engines the boat reports and lay them out for you. The background can be plain, a photo you choose, or one that suits the weather and the time of day.

<img src="docs/screenshots/home-photo.jpg" alt="Home over a photo of a catamaran under sail, with widgets for speed, wind, depth, course and a battery" width="800">

The widgets are the ones that come with the UI. Plugins can't add their own yet.

### Notifications

[Notifications](docs/features/notifications.md) has every alarm and warning on the boat in one list, most urgent first. When one person acknowledges an alarm, every device shows it. The web UI makes no sound yet, and only shows notifications while it's open.

## Philosophy

Signal K has strong opinions about how instruments connect to each other, and almost none about how they connect to people. Its interface is called "admin", and the first page shows deltas per second, not the depth or the state of the batteries.

Without a home for people, every big app tries to become one, and each builds its own widgets, alerts, settings and night mode. The web apps on Signal K's demo server have [15 page backgrounds, 17 font stacks and seven ways](docs/research/02-signalk-ui-ecosystem.md) of treating someone who isn't signed in.

We think it should work like this:

- **A boat has one place to start.** It's the first screen you open aboard, and it shows how the boat is doing. Administration is there when you need it.
- **Most plugins don't need a UI.** A tide plugin supplies stations and predictions. The chart draws the stations, and a widget shows the next high tide. Its author has less to build, and the crew has one interface to learn.
- **Signal K holds the facts.** Units, alarm limits and acknowledgments are kept in the server, so every app agrees.
- **Any interface can be replaced, this one included.** What has to be shared is how plugins contribute to one, and Signal K should define that.

The [philosophy](docs/philosophy.md) has the rest.

## What it would help to have in the server

Nothing here is needed to run this UI. Building a second interface on the server's APIs showed where a client has to guess or work around something, and we wrote those places down:

- [Server issues](docs/server-issues.md) lists behavior that looks like a bug or a gap, with the evidence for each and what would need to change. We mean to report each one upstream or send a fix.
- [Server changes to propose](docs/plans/roadmap.md#server-changes-to-propose) lists features, such as loading a new add-on without a restart.

## Install

### On your server

In the stock admin UI, open the app store, find Signal K UI, install it and restart the server. Or run this in your Signal K configuration folder (usually `~/.signalk`) and restart:

```sh
npm install signalk-ui
```

With security off, the server can't restart itself, so restart it the way you start it.

It opens at `/ui/`, and becomes the page the server's address opens. See [where it lives](#where-it-lives) to change that.

To remove this UI, uninstall it from the app store, or run `npm uninstall signalk-ui` in the same folder, and restart. If the server's address then leads nowhere, the server had saved `/ui/` as its landing page: remove `"landingPage": "/ui/"` from its `settings.json` and restart. The stock admin UI opens at `/admin/` either way.

To try what's on `main` before it's released, install `https://pkg.pr.new/signalk-ui@main` instead.

### On an iPhone or iPad

[Join the test on TestFlight](https://testflight.apple.com/join/9FPty6gn), Apple's app for trying apps before they're released. It needs iOS or iPadOS 26.1 or later. The app connects to any Signal K server, with or without this plugin. It is early, and [does less than the web UI](ios/parity.md).

## Where it lives

The UI is at `/ui/` on the server. `/signalk-ui/`, where the server puts every webapp, redirects there.

It also becomes the page the server's own address opens, unless the server's settings already name a landing page. To keep the stock admin UI there, turn off "Use as default server landing page" in this plugin's settings.

To open it like an app, add it to your device's home screen. Browsers that install web apps also give it a window of its own, which Chrome does only over HTTPS.

## Plugins with their own settings screen

They get React 19. A screen that only works with an older React shows a link to the stock admin UI instead. Screens are drawn for a white page, and the dark and night themes recolor them.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers setting up, testing, pull requests and releases. The [docs](docs/README.md) hold the roadmap, specs and research.

## License

[Apache-2.0](LICENSE)

Home's background photos are provided by [Pexels](https://www.pexels.com) under its own license. They aren't part of this package: a boat fetches them from Pexels.

The package bundles other open source projects. Each build lists them with their licenses in `dist/licenses.md`, which the plugin serves at `/ui/licenses.md`.
