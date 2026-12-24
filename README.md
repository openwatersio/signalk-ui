# Signal K UI

Signal K UI is a replacement for the admin UI that comes with [Signal K](https://signalk.org) server. You can set up and look after the server from a phone, a tablet or a computer. It also has dashboards, widgets and notifications for the crew to use day to day.

It [installs](#install) as a plugin and needs no changes to the server. The stock admin UI stays where it is, and a few jobs, such as setting up Bluetooth sensors, still need it. The [roadmap](docs/plans/roadmap.md#parity) lists them.

<img src="docs/screenshots/home.png" alt="Home in dark colors, with widgets for an engine, a battery, solar, tanks, speed, wind, depth and course, beside two apps" width="800">

## Phone, tablet and desktop

Every page is laid out for a phone first, with controls sized for a finger. A larger screen shows more at once.

| Phone                                                                                       | Tablet                                                                                    | Desktop                                                                                     |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/width-phone.png" alt="Adding an add-on, on a phone" width="150"> | <img src="docs/screenshots/width-tablet.png" alt="The same page on a tablet" width="265"> | <img src="docs/screenshots/width-desktop.png" alt="The same page on a desktop" width="420"> |

There are native apps for [iOS](ios) and [Android](android) too, built from the same design. They are early and do less than the web UI, and neither is in an app store yet. What each can do is listed for [iOS](ios/parity.md) and [Android](android/parity.md).

## Light, dark and night

The colors [follow the boat](docs/features/colors.md): light by day, dark at night, and red at night underway to protect night vision. You can also pick one and keep it.

| Light                                                                                | Dark                                                                               | Night                                                                                    |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/colors-light.png" alt="Home in light colors" width="275"> | <img src="docs/screenshots/colors-dark.png" alt="Home in dark colors" width="275"> | <img src="docs/screenshots/colors-night.png" alt="Home in red night colors" width="275"> |

## In place of the admin UI

### Data

The stock Data Browser is a table of Signal K paths. Here you browse data the way you browse settings on a phone: open Wind, then Apparent wind speed. Names are in plain words and values are in the units you chose. A value's source, alarm limits and settings are on the same page as the value.

<img src="docs/screenshots/data.png" alt="Data in three columns: groups, the wind values, and apparent wind speed with its alarm limits and source" width="800">

### Add-ons

Plugins and webapps are both add-ons here, and each has one page. You install it, set it up, turn it on and read its log there. In the stock admin UI those jobs are spread over the store, the plugin configuration page and the server log.

<img src="docs/screenshots/addon.png" alt="An add-on's page, with its switch, data, log and settings" width="800">

### Settings

Settings are grouped by what you want to change, such as the boat, its people or its connections, and described without server jargon. If you don't know where something is, search takes you to the exact setting.

<img src="docs/screenshots/settings.png" alt="Settings, grouped under the boat, people and devices, and data" width="800">

## Beyond the admin UI

### Dashboards and widgets

Home is a set of pages you arrange yourself, with widgets and apps side by side. Ready-made pages find the batteries, tanks and engines the boat reports and lay them out for you. The background can be plain, a photo you choose, or one that suits the weather and the time of day.

The widgets are the ones that come with the UI. Plugins can't add their own yet, and the [format for that](docs/specs/widgets.md) is a draft.

<img src="docs/screenshots/home-photo.jpg" alt="Home over a photo of a catamaran under sail, with widgets for speed, wind, depth, course and a battery" width="800">

### Notifications

Alarms and warnings from anything on the boat are in one list, most urgent first. When one person acknowledges an alarm, every device shows it. Admins also see updates and requests for access. The web UI makes no sound yet, and only shows notifications while it's open. [How notifications work](docs/features/notifications.md) has the details.

<img src="docs/screenshots/notifications.png" alt="Notifications, with an alarm, a warning and an alert waiting" width="800">

## How it's designed

Signal K connects a boat's instruments to each other. This UI connects them to the people aboard. A few ideas guide it:

- Lists, switches and menus work as they do on a phone or tablet, so there is little to learn.
- Things have the names people say aloud, and a button says what it will do.
- You change something where you see it, and it has the same name everywhere.
- Plugins supply data, notifications and settings, and the UI takes care of units, layout and night colors. Plugin authors have less to build, and the crew has one interface to learn.
- Units, alarm limits and acknowledgments are kept in Signal K, so other apps can use them too.

The [philosophy](docs/philosophy.md) and the [design guidelines](docs/design/README.md) have the rest.

## Install

In the stock admin UI, open the app store, find Signal K UI, install it and restart the server. Or run this in your Signal K configuration folder (usually `~/.signalk`) and restart:

```sh
npm install signalk-ui
```

It opens at `/ui/`, and becomes the page the server's address opens. See [where it lives](#where-it-lives) to change that. To remove it, uninstall it from the app store, or run `npm uninstall signalk-ui` in the same folder, and restart.

To try what's on `main` before it's released, install `https://pkg.pr.new/signalk-ui@main` instead.

## Where it lives

The UI is at `/ui/` on the server. `/signalk-ui/`, where the server puts every webapp, redirects there.

It also becomes the page the server's own address opens, unless the server's settings already name a landing page. To keep the stock admin UI there, turn off "Use as default server landing page" in this plugin's settings.

The server can save that landing page to its `settings.json`. If its address leads nowhere after this plugin is uninstalled, remove `"landingPage": "/ui/"` from that file.

To open it like an app, add it to your device's home screen. Browsers that install web apps also give it a window of its own, which Chrome does only over HTTPS.

## Plugins with their own settings screen

They get React 19. A screen that only works with an older React shows a link to the stock admin UI instead. Screens are drawn for a white page, and the dark and night themes recolor them.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers setting up, testing, pull requests and releases. The [docs](docs/README.md) hold the roadmap, specs and research.

## License

[Apache-2.0](LICENSE)

Home's background photos are provided by [Pexels](https://www.pexels.com) under its own license. They aren't part of this package: a boat fetches them from Pexels.

The package bundles other open source projects. Each build lists them with their licenses in `dist/licenses.md`, which the plugin serves at `/ui/licenses.md`.
