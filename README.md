# Signal K UI

A new user interface for [Signal K](https://signalk.org), starting with extensions: find them, install them and set them up in one place. It's a Signal K plugin that runs beside the standard admin UI, and it needs no changes to the server.

It's a prototype and isn't on npm yet.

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

| Command                           | What it does                                                                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                   | Checks types, lint and formatting                                                                                                                           |
| `npm run format`                  | Formats everything                                                                                                                                          |
| `npm test`                        | Runs the unit tests                                                                                                                                         |
| `npm run test:e2e`                | Runs the browser tests on their own server, including a real install, restart and uninstall. Needs `npx playwright install chromium` once, and the internet |
| `npm run build`                   | Builds the UI into `dist/`, which is what the plugin serves                                                                                                 |
| `npm run server -- --no-security` | Runs the local server with security off                                                                                                                     |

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
