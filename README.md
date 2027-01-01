# Signal K UI

Signal K connects a boat's instruments to each other. Signal K UI connects them to the people aboard. It is:

- **An interface for the whole boat,** on a phone, a tablet or a computer, in a browser or a native app. The crew gets dashboards, widgets and notifications, and whoever looks after the server can set it up here instead of in the admin UI that comes with [Signal K](https://signalk.org).
- **A design system** that the web and native apps share: [colors and shapes](design), and [guidelines](docs/design/README.md) for how a screen should work on a boat.
- **An opinion** about how Signal K should reach people, and what plugins should and shouldn't have to build. That is the [philosophy](#philosophy).

**[Docs](docs/README.md) | [Philosophy](docs/philosophy.md) | [Roadmap](docs/ROADMAP.md) | [Design](docs/design/README.md) | [Contributing](CONTRIBUTING.md)**

## Try it

[Open the demo](https://signalk-ui-demo.brandon-782.workers.dev) to use the web UI with live data from [Signal K's demo server](https://demo.signalk.org). No account is needed. Requests go to that server through Cloudflare, and Home's photos come from Pexels.

## Install

- **Web**: Search "Signal K UI" in the app store.
- **iOS**: [Join the test on TestFlight](https://testflight.apple.com/join/9FPty6gn) (iOS 26.1 or later)
- **Android**: [Join the group](https://groups.google.com/g/signalk-android) to hear when the test opens on Google Play (Android 8 or later)

## Features

### Phone, tablet and desktop

Every page is laid out for a phone first, with controls sized for a finger. A larger screen shows more at once.

| Phone                                                                                          | Tablet                                                                                    | Desktop                                                                                     |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/width-phone.png" alt="Installing a plugin, on a phone" width="150"> | <img src="docs/screenshots/width-tablet.png" alt="The same page on a tablet" width="265"> | <img src="docs/screenshots/width-desktop.png" alt="The same page on a desktop" width="420"> |

There are native apps for [iOS](ios) and [Android](android) too, built from the same design.

### Light, dark and night

The colors [follow the boat](docs/features/colors.md): light by day, dark at night, and red at night underway to protect night vision. You can also pick one and keep it.

| Light                                                                                | Dark                                                                               | Night                                                                                    |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/colors-light.png" alt="Home in light colors" width="275"> | <img src="docs/screenshots/colors-dark.png" alt="Home in dark colors" width="275"> | <img src="docs/screenshots/colors-night.png" alt="Home in red night colors" width="275"> |

### Admin

- **[Data](docs/features/data.md):** the stock Data Browser is a table of Signal K paths. Here you browse data the way you browse settings on a phone, with names in plain words and values in the units you chose.
- **[Plugins](docs/features/plugins.md):** you install a plugin, set it up, enable it and read its log on one page. In the stock admin UI those jobs are spread over several.
- **[Settings](docs/features/settings.md):** settings are grouped by what you want to change, not by how the server is built. Search takes you to the exact one.
- **[Signing in](docs/features/signing-in.md):** someone without an account can request one from the sign-in page, and an admin approves it in Notifications.

| Data                                                                                                                                           | A plugin                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/data.png" alt="The boat's wind values in Data, with one value's settings and alarm limits beside them" width="410"> | <img src="docs/screenshots/plugin.png" alt="A plugin's page, with its settings" width="410"> |

### Dashboards and widgets

[Home](docs/features/home.md) is the first of the dashboards you arrange yourself, with widgets and apps side by side. Templates find the batteries, tanks and engines the boat reports and lay them out for you.

<img src="docs/screenshots/home-photo.jpg" alt="Home over a photo of rippling blue water, with widgets for a battery, an engine, solar, tanks, speed, wind, depth and course" width="800">

The widgets are the ones that come with the UI. Plugins can't add their own yet.

The [background](docs/features/home.md#background) can be plain, a photo you choose, or one that suits the weather, the light and what the boat is doing.

<table>
  <tr>
    <td><img src="docs/screenshots/background-turquoise.jpg" alt="Home over a photo of a boat turning over turquoise water, from above" width="270"></td>
    <td><img src="docs/screenshots/background-rock.jpg" alt="Home over a photo of a rocky point in deep blue water" width="270"></td>
    <td><img src="docs/screenshots/background-sunset.jpg" alt="Home over a photo of a sailboat at sunset" width="270"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/background-dawn.jpg" alt="Home over a photo of pink clouds at dawn" width="270"></td>
    <td><img src="docs/screenshots/background-aurora.jpg" alt="Home over a photo of the northern lights" width="270"></td>
    <td><img src="docs/screenshots/background-stars.jpg" alt="Home over a photo of the Milky Way" width="270"></td>
  </tr>
</table>

### Notifications

[Notifications](docs/features/notifications.md) has every alarm and warning on the boat in one list, most urgent first. When one person acknowledges an alarm, every device shows it. An alarm nobody answers sounds more and more urgent. The web UI shows and sounds them only while it's open.

## Philosophy

Signal K has strong opinions about how instruments connect to each other, and almost none about how they connect to people. Its interface is called "admin", and the first page shows deltas per second, not the depth or the state of the batteries.

Without a home for people, every big app tries to become one, and each builds its own widgets, alerts, settings and night mode. The web apps on Signal K's demo server have [15 page backgrounds, 17 font stacks and seven ways](docs/research/signal-k/signalk-ui-ecosystem.md) of treating someone who isn't signed in.

We think it should work like this:

- **A boat has one place to start.** It's the first screen you open aboard, and it shows how the boat is doing. Administration is there when you need it.
- **Most plugins don't need a UI.** A tide plugin supplies stations and predictions. The chart draws the stations, and a widget shows the next high tide. Its author has less to build, and the crew has one interface to learn.
- **Signal K holds the facts.** Units, alarm limits and acknowledgments are kept in the server, so every app agrees.
- **Any interface can be replaced, this one included.** What has to be shared is how plugins contribute to one, and Signal K should define that.

The [philosophy](docs/philosophy.md) has the rest.

## What it would help to have in the server

Nothing here is needed to run this UI. Building a second interface on the server's APIs showed where a client has to guess or work around something, and we wrote those places down:

- [Server issues](docs/server-issues.md) lists behavior that looks like a bug or a gap, with the evidence for each and what would need to change. We mean to report each one upstream or send a fix.
- [Server changes to propose](docs/ROADMAP.md#server-changes-to-propose) lists features, such as loading a new plugin without a restart.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers setting up, testing, pull requests and releases. The [docs](docs/README.md) hold the roadmap, specs and research.

## License

[Apache-2.0](LICENSE)

Home's background photos are provided by [Pexels](https://www.pexels.com) under its own license. They aren't part of this package: a boat fetches them from Pexels.

The package bundles other open source projects. Each build lists them with their licenses in `dist/licenses.md`, which the plugin serves at `/ui/licenses.md`.
