# Signal K UI

A new user interface for [Signal K](https://signalk.org) and everyone aboard. Open the boat's apps, watch its data, answer its notifications, and look after its add-ons and settings, on a phone, a tablet or a helm display. It's a Signal K plugin that runs beside the standard admin UI, and it needs no changes to the server.

## Why it exists

Signal K connects a boat's instruments to each other. This UI connects them to the people aboard. It's meant to be the first screen you open on the boat.

Most plugins shouldn't need their own map, webapp or shell. They should provide data and widgets that flow into a few shared places: Home, a chart, notifications and settings. Plugin authors then have less to build, and everyone aboard has one interface to learn.

Notifications and settings work this way today. Widgets are [designed but not built](docs/specs/widgets.md). [The philosophy](docs/philosophy.md) explains the rest.

## Install

In the Signal K admin UI, open the app store, find Signal K UI, install it and restart the server. Or run this in your Signal K configuration folder (usually `~/.signalk`) and restart:

```sh
npm install signalk-ui
```

It opens at `/ui/`, and becomes the page the server's address opens. See [where it lives](#where-it-lives) to change that. To remove it, uninstall it from the app store, or run `npm uninstall signalk-ui` in the same folder, and restart.

To try what's on `main` before it's released, install `https://pkg.pr.new/signalk-ui@main` instead.

## Features

### Home

Every app on the boat, one tap away, under the boat's name, beside widgets that show what the boat reports. Both can be rearranged, across several pages. Behind it is a photo to suit the weather, the light and what the boat is doing, or one you choose.

<img src="docs/screenshots/home.png" alt="Home, with a tile for each app" width="720">

### Data

Browse everything the boat reports, level by level, with values that update live. Search by name, or filter to one source. Each value shows where it comes from, and can have its own units, name and alarm limits. Other vessels on AIS are there too, nearest first. Pause holds every value still while you read or compare them.

| Browsing                                                                                            | A value                                                                                                          | Adding an alarm limit                                                                         |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/data-group.png" alt="Wind values listed beside their group" width="260"> | <img src="docs/screenshots/data.png" alt="Depth below transducer, with its source and alarm limits" width="260"> | <img src="docs/screenshots/alarm-limit.png" alt="The form for a new alarm limit" width="260"> |

### Notifications

One place for everything on the boat that needs the crew's attention: a low battery, shallow water, a man overboard, or anything an add-on reports, most urgent first. Acknowledge or silence it on one device and every device knows. Admins also see updates, access requests and a restart that's needed. There is no sound yet.

<img src="docs/screenshots/notifications.png" alt="Notifications, with an alarm, a warning and an alert waiting" width="720">

### Add-ons

Find add-ons, install them and set them up in one place. Installed add-ons show whether they are on, and each has its settings, its data and its log together.

| Installed                                                                               | Adding one                                                                                             | Settings                                                                                                   |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/addons.png" alt="The list of installed add-ons" width="260"> | <img src="docs/screenshots/add-addons.png" alt="Popular add-ons and categories to browse" width="260"> | <img src="docs/screenshots/addon-settings.png" alt="Settings for the NMEA 2000 Output add-on" width="260"> |

### Settings

The boat's details, users and devices, security, connections to instruments, source priority, and the server's network settings, log, data logs, backups and features. Search finds a single setting and goes straight to it.

| Settings                                                                      | Security                                                                      | A device on a connection                                                                        | Server log                                                                   |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| <img src="docs/screenshots/settings.png" alt="The Settings page" width="195"> | <img src="docs/screenshots/security.png" alt="Security settings" width="195"> | <img src="docs/screenshots/source-device.png" alt="One instrument on a connection" width="195"> | <img src="docs/screenshots/server-log.png" alt="The server log" width="195"> |

### Light, dark and night, automatically

The colors follow the boat. By day the UI is light. At night it is dark, and it turns red to protect night vision while the boat is underway. It reads `environment.displayMode`, then `environment.mode`, and `navigation.state` for whether the boat is underway. A boat that reports neither mode gets the device's light or dark preference. To choose the colors yourself, open Preferences in the account menu.

| Day                                                                                                                    | Night, at anchor                                                               | Night, underway                                                                      |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| <img src="docs/screenshots/appearance-light.png" alt="Light colors, with Automatic chosen in Preferences" width="260"> | <img src="docs/screenshots/appearance-dark.png" alt="Dark colors" width="260"> | <img src="docs/screenshots/appearance-night.png" alt="Red night colors" width="260"> |

### Phones, tablets and helm displays

Every screen works from a phone up to a helm display, with touch-sized controls.

Add it to a home screen and it gets the Signal K icon and name. Browsers that install web apps also give it a window of its own, which Chrome does only over HTTPS. The device's status bar and the window's title bar take the color of the page, or of the top of Home's photo. On an iPhone or iPad's home screen the photo itself runs under the status bar.

| Home                                                                          | Data                                                                             | Add-ons                                                                            |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| <img src="docs/screenshots/phone-home.png" alt="Home on a phone" width="200"> | <img src="docs/screenshots/phone-data.png" alt="A value on a phone" width="200"> | <img src="docs/screenshots/phone-addons.png" alt="Add-ons on a phone" width="200"> |

## Where it lives

The UI is at `/ui/` on the server. `/signalk-ui/`, where the server puts every webapp, redirects there.

It also becomes the page the server's own address opens, unless the server's settings already name a landing page. To keep the standard admin UI there, turn off "Use as default server landing page" in this plugin's settings.

The server can save that landing page to its `settings.json`. If its address leads nowhere after this plugin is uninstalled, remove `"landingPage": "/ui/"` from that file.

## Plugins with their own settings screen

They get React 19. A screen that only works with an older React shows a link to the standard admin UI instead. Screens are drawn for a white page, and the dark and night themes recolor them.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers setting up, testing, pull requests and releases. The [docs](docs/README.md) hold the roadmap, specs and research.

## License

[Apache-2.0](LICENSE)

Home's background photos are provided by [Pexels](https://www.pexels.com) under its own license. They aren't part of this package: a boat fetches them from Pexels.

The package bundles other open source projects. Each build lists them with their licenses in `dist/licenses.md`, which the plugin serves at `/ui/licenses.md`.
