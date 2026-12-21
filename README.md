# Signal K UI

A new user interface for [Signal K](https://signalk.org), starting with extensions: find them, install them and set them up in one place. It's a Signal K plugin that runs beside the standard admin UI, and it needs no changes to the server.

It's a prototype and isn't on npm yet.

## Development

You need Node.js 22.12 or later.

```sh
npm install
npm run server   # a local Signal K server with sample data, at http://localhost:3000
npm run dev      # this UI with live reload, at http://localhost:5173/signalk-ui/
```

Run the last two in separate terminals, and sign in as `admin` with the password `admin`. The first `npm run server` installs the latest Signal K server into `.signalk/`.

To work against another Signal K server, skip `npm run server`, copy [.env.example](.env.example) to `.env.local` and set `SIGNALK_URL`. Anything you install or change in the UI then happens on that server.

| Command                           | What it does                                                                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                   | Checks types, lint and formatting                                                                                                                           |
| `npm run format`                  | Formats everything                                                                                                                                          |
| `npm test`                        | Runs the unit tests                                                                                                                                         |
| `npm run test:e2e`                | Runs the browser tests on their own server, including a real install, restart and uninstall. Needs `npx playwright install chromium` once, and the internet |
| `npm run build`                   | Builds the UI into `public/`, which is what the plugin serves                                                                                               |
| `npm run server -- --no-security` | Runs the local server with security off                                                                                                                     |

## Where things are

| Folder                                       | What's in it                                                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [src/styles/theme.css](src/styles/theme.css) | Colors, corners, shadows and type, for light, dark and night                                                    |
| [src/components](src/components)             | Pages, cards, rows and other shared parts. [ui](src/components/ui) has the [shadcn](https://ui.shadcn.com) ones |
| [src/app](src/app)                           | The menu, signing in and restarting                                                                             |
| [src/pages](src/pages)                       | One file for each page                                                                                          |
| [src/dashboard](src/dashboard)               | The apps on the Dashboard                                                                                       |
| [src/extensions](src/extensions)             | What an extension is, plus search and categories                                                                |
| [src/settings](src/settings)                 | The form made from a plugin's settings                                                                          |
| [src/panel](src/panel)                       | The frame for plugins that bring their own settings screen                                                      |
| [src/server](src/server)                     | The only code that talks to Signal K                                                                            |
| [plugin](plugin)                             | The Signal K plugin                                                                                             |

Names, descriptions and categories for well-known extensions come from [docs/starter-set.md](docs/starter-set.md).

## Plugins with their own settings screen

They get React 19. A screen that only works with an older React shows a link to the standard admin UI instead. Screens are drawn for a white page, and the dark and night themes recolor them.

## Design

The [plan](docs/PLAN.md) covers what comes next, [dashboard](docs/dashboard.md) covers the Dashboard, [structure](docs/structure.md) says where things live, and [look](docs/look.md) and [browsing](docs/browsing.md) explain the design.

## License

[Apache-2.0](LICENSE)
