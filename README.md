# Signal K UI

A new user interface for [Signal K](https://signalk.org), starting with add-ons: find them, install them and set them up in one place. It's a Signal K plugin that runs beside the standard admin UI, and it needs no changes to the server.

It's a prototype and isn't on npm yet.

## Features

### Home

Every app on the boat, one tap away, under the boat's name and a glance at how it is doing. Tiles can be rearranged. Behind it is a photo to suit the weather, the light and what the boat is doing, or one you choose.

<img src="docs/screenshots/home.png" alt="Home, with a tile for each app" width="720">

### Data

Browse everything the boat reports, level by level, with values that update live. Search by name, or filter to one source. Each value shows where it comes from, and can have its own units, name and alarm limits. Other vessels on AIS are there too, nearest first.

| Browsing                                                                                            | A value                                                                                                          | Adding an alarm limit                                                                         |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/data-group.png" alt="Wind values listed beside their group" width="260"> | <img src="docs/screenshots/data.png" alt="Depth below transducer, with its source and alarm limits" width="260"> | <img src="docs/screenshots/alarm-limit.png" alt="The form for a new alarm limit" width="260"> |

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

The colors follow the boat. By day the UI is light. At night it is dark, and it turns red to protect night vision while the boat is underway. It reads `environment.displayMode`, then `environment.mode`, and `navigation.state` for whether the boat is underway. A boat that reports neither mode gets the device's light or dark preference. To choose the colors yourself, turn off Automatic in the account menu.

| Day                                                                                                                          | Night, at anchor                                                               | Night, underway                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| <img src="docs/screenshots/appearance-light.png" alt="Light colors, with Automatic checked in the account menu" width="260"> | <img src="docs/screenshots/appearance-dark.png" alt="Dark colors" width="260"> | <img src="docs/screenshots/appearance-night.png" alt="Red night colors" width="260"> |

### Phones, tablets and helm displays

Every screen works from a phone up to a helm display, with touch-sized controls.

Add it to a home screen and it gets the Signal K icon and name. Browsers that install web apps also give it a window of its own, which Chrome does only over HTTPS.

| Home                                                                          | Data                                                                             | Add-ons                                                                            |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| <img src="docs/screenshots/phone-home.png" alt="Home on a phone" width="200"> | <img src="docs/screenshots/phone-data.png" alt="A value on a phone" width="200"> | <img src="docs/screenshots/phone-addons.png" alt="Add-ons on a phone" width="200"> |

## Where it lives

The UI is at `/ui/` on the server. `/signalk-ui/`, where the server puts every webapp, redirects there.

It also becomes the page the server's own address opens, unless the server's settings already name a landing page. To keep the standard admin UI there, turn off "Use as default server landing page" in this plugin's settings.

The server can save that landing page to its `settings.json`. If its address leads nowhere after this plugin is uninstalled, remove `"landingPage": "/ui/"` from that file.

## Development

You need Node.js 22.12 or later.

```sh
npm install
npm run server   # a local Signal K server with sample data, at http://localhost:3000
npm run dev      # this UI with live reload, at http://localhost:5173/ui/
```

Run the last two in separate terminals, and sign in as `admin` with the password `admin`. The first `npm run server` installs the latest Signal K server into `.signalk/`.

To work against another Signal K server, skip `npm run server`, copy [.env.example](.env.example) to `.env.local` and set `SIGNALK_URL`. Anything you install or change in the UI then happens on that server.

| Command                           | What it does                                                                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run check`                   | Checks types, lint and formatting                                                                                                                                                    |
| `npm run format`                  | Formats everything                                                                                                                                                                   |
| `npm test`                        | Runs the unit tests                                                                                                                                                                  |
| `npm run test:e2e`                | Runs the browser tests on their own server, including a real install, restart and uninstall. Needs `npx playwright install chromium` once, and the internet                          |
| `npm run screenshots`             | Takes the screenshots above again, into [docs/screenshots](docs/screenshots), using the browser tests' server. [scripts/screenshots.spec.ts](scripts/screenshots.spec.ts) lists them |
| `npm run build`                   | Builds the UI into `dist/`, which is what the plugin serves                                                                                                                          |
| `npm run server -- --no-security` | Runs the local server with security off                                                                                                                                              |

Each checkout runs the browser tests on its own ports, so test runs in different worktrees can go at the same time without sharing servers. The first run in a checkout claims a free slot from 1 to 99 in `.git/e2e-port-slots/`, which all worktrees share, and keeps it. The test server is at port 3100 plus the slot, and the UI at 3200 plus the slot. CI uses slot 0. To choose the slot yourself, set `E2E_PORT_SLOT`. [test/ports.ts](test/ports.ts) has the details.

## Previews and releases

Every push to `main`, and every pull request from a branch of this repository, is published to [pkg.pr.new](https://pkg.pr.new) so it can be installed on a Signal K server before it's released. The install command is in a comment on the pull request and in the Preview workflow's log. Pull requests from forks get no preview.

To release, publish a GitHub release from the tip of `main` with a tag like `v1.2.3`, higher than the version on npm. The Release workflow publishes that version to npm, then commits the version number to `main`. If that commit fails after the publish, re-run the `version` job.

## Where things are

| Folder                                       | What's in it                                                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [src/styles/theme.css](src/styles/theme.css) | Colors, corners, shadows and type, for light, dark and night                                                    |
| [src/components](src/components)             | Pages, cards, rows and other shared parts. [ui](src/components/ui) has the [shadcn](https://ui.shadcn.com) ones |
| [src/app](src/app)                           | The menu, signing in and restarting                                                                             |
| [src/pages](src/pages)                       | One file for each page                                                                                          |
| [src/home](src/home)                         | The apps on Home                                                                                                |
| [src/widgets](src/widgets)                   | The widgets on Home: their types, settings and how they are drawn                                               |
| [src/addons](src/addons)                     | What an add-on is, plus search and categories                                                                   |
| [src/notifications](src/notifications)       | What a notification is, and the parts that show and answer one                                                  |
| [src/settings](src/settings)                 | The form made from a plugin's settings                                                                          |
| [src/panel](src/panel)                       | The frame for plugins that bring their own settings screen                                                      |
| [src/server](src/server)                     | The only code that talks to Signal K                                                                            |
| [plugin](plugin)                             | The Signal K plugin                                                                                             |

Names, descriptions and categories for well-known add-ons come from [docs/starter-set.md](docs/starter-set.md).

## Plugins with their own settings screen

They get React 19. A screen that only works with an older React shows a link to the standard admin UI instead. Screens are drawn for a white page, and the dark and night themes recolor them.

## Design

The [plan](docs/PLAN.md) covers what comes next, [home](docs/home.md) covers Home, [structure](docs/structure.md) says where things live, [look](docs/look.md) and [browsing](docs/browsing.md) explain the design, and [design](docs/design.md) holds the rules a screen is checked against.

## License

[Apache-2.0](LICENSE)

Home's background photos are provided by [Pexels](https://www.pexels.com) under its own license. They aren't part of this package: a boat fetches them from Pexels.
