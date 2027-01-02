# Contributing

Every change follows the Open Waters [rigor rules](https://github.com/openwatersio/.github/blob/main/docs/agents/rigor.md). The first of them: when something fails or looks wrong, find the cause and fix it there instead of working around it. When the cause is in Signal K server, write it down in [docs/server-issues.md](docs/server-issues.md).

## What belongs here

The [philosophy](docs/philosophy.md) says what this UI is for. Before adding something, ask:

- Does it help someone aboard, or only an admin? If only an admin, does it belong in Settings or Plugins?
- Could a plugin provide it as data or a widget?
- Is it specific to one plugin? If so, what general extension point would cover it?
- Would another app need the same fact? If so, it belongs in Signal K.

### Fixes

A fix needs a case that has happened, or one that can: something that both the [Signal K specification](https://signalk.org/specification/latest/) and the server's own checks let through. Code for a case that can't occur still has to be read, tested and kept.

Before queuing or building a fix for an unusual path, ID or name, look up what is allowed:

- **In the specification.** The patterns in its [schemas](https://github.com/SignalK/specification/tree/master/schemas) say which characters each part of a path can have. Most named parts, such as a battery's, are letters and digits only.
- **In the server.** Find where it saves or accepts the value and read what it refuses. It saves a unit preset, for example, only under a name of letters, digits, `_` and `-`.

A reviewer's "what if", or a line under a pull request's known limitations, isn't a bug until someone has looked. If the case can't occur, say so with what you found, and leave the code as it is.

If the server accepts what the specification forbids, add it to [docs/server-issues.md](docs/server-issues.md) and write no code for it here.

## Layout

| Folder                                       | What's in it                                                                                                     |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [src/styles/theme.css](src/styles/theme.css) | Colors, corners, shadows and type, for light, dark and night                                                     |
| [src/components](src/components)             | Pages, cards, rows and other shared parts. [ui](src/components/ui) has the [shadcn](https://ui.shadcn.com) ones  |
| [src/app](src/app)                           | The menu, signing in and restarting                                                                              |
| [src/pages](src/pages)                       | One file for each page                                                                                           |
| [src/home](src/home)                         | The apps on Home                                                                                                 |
| [src/widgets](src/widgets)                   | The widgets on Home: their types, settings and how they are drawn                                                |
| [src/plugins](src/plugins)                   | What a plugin or app is, plus search and categories                                                              |
| [src/notifications](src/notifications)       | What a notification is, and the parts that show and answer one                                                   |
| [src/settings](src/settings)                 | The form made from a plugin's settings, and the pages of settings that are [files](docs/specs/settings-forms.md) |
| [src/panel](src/panel)                       | The frame for plugins that bring their own settings screen                                                       |
| [src/server](src/server)                     | The only code that talks to Signal K                                                                             |
| [gallery](gallery)                           | A page for working on widgets, with each one drawn in every state. It isn't in the build                         |
| [plugin](plugin)                             | The Signal K plugin                                                                                              |
| [demo](demo)                                 | The Cloudflare Worker behind the [demo](#demo)                                                                   |
| [design](design)                             | The colors and corners the web and native apps share                                                             |
| [test/contract](test/contract)               | Test cases the web and native apps share                                                                         |
| [ios](ios), [android](android)               | The native apps. Each README says how to build it and how it follows the web                                     |

Names, descriptions and categories for well-known plugins come from [src/plugins/starter-set.md](src/plugins/starter-set.md).

## Docs

[docs/README.md](docs/README.md) lists them. The core docs come first, and the rest have a folder for each kind:

- [features](docs/features) says how something built works, and is true of the UI today.
- [specs](docs/specs) says what something should do, and how much of it is built.
- [native](docs/native) has the plan for the iOS and Android apps, and how the design becomes native.
- [proposals](docs/proposals) are put forward for a decision. Each is a snapshot of when it was written, and isn't kept up to date. What was decided is in the specs.
- [research](docs/research) is a library of what we found out, by subject. Each note is true as of the date of its evidence, and is corrected when new evidence disproves it. Its [README](docs/research/README.md) lists the notes and has the rules for writing one.

Many people have built Signal K and its apps, and they read these docs. Say what a better experience looks like and why. Where a shortcoming matters, state it as a fact with its evidence, and leave out judgments of the work or the people behind it.

## Getting started

You need Node.js 22.12 or later. CI uses the version in [mise.toml](mise.toml), which `mise install` installs.

```sh
npm install
npm run server   # a local Signal K server with sample data, at http://localhost:3000
npm run dev      # this UI with live reload, at http://localhost:5173/ui/
```

Run the last two in separate terminals, and sign in as `admin` with the password `admin`. `npm run server` installs the Signal K server in [test/signalk-server](test/signalk-server/package.json) into `.signalk/`, and installs it again when that version changes. CI tests with the same one. Dependabot looks for a new release every weekday and opens a pull request for it. A test that fails there shows what the release breaks.

Each worktree needs its own `npm install`. To read the server's source, download the version you need instead of looking for a copy: `npm pack signalk-server@2.38.2` puts it in the current folder as a `.tgz` file. Before relying on one of the server's defaults, check its [main branch](https://github.com/SignalK/signalk-server) too, where it may have changed since.

To work against another Signal K server, skip `npm run server`, copy [.env.example](.env.example) to `.env.local` and set `SIGNALK_URL`. Anything you install or change in the UI then happens on that server.

## Commands

| Command                                 | What it does                                                                                                                                                                                                     |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run src/data/model.test.ts` | Runs one file of unit tests                                                                                                                                                                                      |
| `npm run test:e2e -- plugins.spec.ts`   | Runs one file of browser tests. Add `-g 'part of a name'` for one test                                                                                                                                           |
| `npm run check`                         | Checks types, lint and formatting                                                                                                                                                                                |
| `npm run format`                        | Formats everything                                                                                                                                                                                               |
| `npm test`                              | Runs the unit tests                                                                                                                                                                                              |
| `npm run test:e2e`                      | Runs the browser tests on their own servers. The real install, update and uninstall of a plugin [run only in CI](#published-plugins). Needs `npx playwright install chromium` once, and the internet             |
| `npm run screenshots`                   | Takes the pictures in the README and the feature pages again, into [docs/screenshots](docs/screenshots), using the browser tests' servers. [scripts/screenshots.spec.ts](scripts/screenshots.spec.ts) lists them |
| `npm run gallery`                       | Takes a picture of each widget in every state. See [Widget gallery](#widget-gallery)                                                                                                                             |
| `npm run perf`                          | Measures what each page costs the browser while a busy boat streams to it, on a server of its own. [scripts/perf.mjs](scripts/perf.mjs) lists the pages and options                                              |
| `npm run build`                         | Builds the UI into `dist/`, which is what the plugin serves                                                                                                                                                      |
| `npm run server -- --no-security`       | Runs the local server with security disabled                                                                                                                                                                     |

Name a browser test file in full, with `.spec.ts`. The name is matched against the whole path, so in a folder called `addons-page` the word `addons` runs every test. When a test fails now and then, run it alone with `--repeat-each=12` before calling it random: a real bug often shows up that way.

The browser tests run in parallel, and each worker has a Signal K server of its own that keeps its state from one test to the next. Any other test may run before or after a test on the same server, so a test can't rely on what another left behind, and puts back a change that another could trip over. To use fewer workers on a busy machine, run `npm run test:e2e -- --workers=2`. The servers' logs are in `test-results/`.

No test server starts with an update waiting, whatever npm lists: [test/npm-search.mjs](test/npm-search.mjs) has npm list Signal K, this plugin and the plugins that come with Signal K at the version the server has. A test that needs an update answers for the store itself, or installs an old version of a plugin that doesn't come with Signal K.

Each checkout runs the browser tests on its own ports, so test runs in different worktrees can go at the same time without sharing servers. Two runs in one checkout can't: the second one deletes the first one's files. The first run in a checkout claims a free slot from 1 to 99 in `.git/e2e-port-slots/`, which all worktrees share, and keeps it. CI uses slot 0. To choose the slot yourself, set `E2E_PORT_SLOT`. [test/ports.ts](test/ports.ts) works out each worker's ports from the slot.

### Published plugins

A published plugin is someone else's code, so it is installed and run only in CI on a GitHub-hosted runner, not on your computer or on a runner of our own.

- A test that installs one from the store starts with `test.skip(!IS_ON_GITHUBS_RUNNER, ONLY_ON_GITHUBS_RUNNER)` from [test/hosted.ts](test/hosted.ts). Two do, both in [plugins.spec.ts](test/e2e/plugins.spec.ts): the real install, restart and uninstall, and the update from Notifications. They are skipped on your computer, so a change to installing, updating or removing a plugin is tested for real by CI alone.
- A script that installs one refuses to start anywhere else, as `schemas.mjs` of [the plugin report](scripts/plugin-report/README.md) does. Its `--here` is for a machine that may be thrown away.
- A job that can reach either stops on a runner that isn't GitHub-hosted, as the browser tests' and the plugin report's do. Our own Macs take only the [iOS app's job](.github/workflows/ios-app.yml), which installs no published plugin.
- Everywhere else a test answers for the store itself or uses a plugin in this repository, such as [test/switch-plugin](test/switch-plugin). The packages a test server starts with, Signal K and the plugins it comes with, are pinned in [test/signalk-server](test/signalk-server).

The check reads what the environment says, so it guards against a mistake, not against someone who sets the variables by hand.

### How long the tests take

CI writes what each run of the browser, Android and iPhone tests took. So does `npm run test:e2e` on your computer, Gradle when you start it with `node scripts/test-logs/gradle.mjs` and the tasks to run, and `xcodebuild` when you put `node scripts/test-logs/xcode.mjs` in its place. CI splits the browser tests over three machines, which run at the same time. On GitHub, the run's page shows the total, the most memory and the slowest tests, for each of the three. [join.mjs](scripts/test-logs/join.mjs) then makes one log of them, in which each line has its `part`, and its times count from that part's start. The full logs are attached to the run as `test-logs-browser`, `test-logs-android` and `test-logs-ios`, whether it passed or not, and GitHub keeps them for 90 days. Yours are in `test-logs/`:

- `run.json` has the result, the time, the machine, and the processor time and memory of each kind of process.
- `tests.jsonl` has a line for each test. A browser test's line also has each of its steps, and what its worker's server, browser and test process used while it ran. An iPhone test's has what every kind of process used, and the most memory in use on the whole machine.
- `resources.jsonl` has a line for each second, with what each kind of process used.

`npm run test:compare` downloads the logs of the last 10 runs on `main` with `gh`, and shows which tests changed by more than a slower machine explains. Add `-- --branch my-change` to compare a branch's last run with them, `-- android` or `-- ios` for the apps' tests, or `-- --runs 30` to look further back.

The iPhone log has the tests in the simulator, not those of the app's Swift package. The Android log only has the tests that ran. Gradle skips those whose code hasn't changed since they last passed, so a run can have none.

The `tests` process also serves the UI to the browser, so the two can't be told apart. Memory counts what processes share once for each, so the browser's looks larger than it is, and the simulator's much larger. The whole machine's doesn't have that problem, but on a Mac it includes what macOS only keeps to be quicker. Also on a Mac, the time of a process that starts and ends within a second can be missed.

Anyone can read the logs of a run on GitHub. They hold the names of tests, steps and kinds of process. Keep commands, settings and the text of errors out of them. Set `TEST_LOGS_MACHINE` to have them say that in place of what the machine is, as they do on [our Mac](docs/native/ci-mac.md).

### Widget gallery

`npm run dev` also serves the widget gallery, at http://localhost:5173/ui/gallery.html. It draws every widget in every state, at each size it comes in, as large as Home draws it on a tablet and on a phone. The values are samples, so it needs no Signal K server. Use it to check a change to a widget instead of building a page for that.

The address holds what is shown: `?widget=battery&look=night` is one widget in the night colors, and `#tank` goes to the tank. The widgets come from [the built-in definitions](src/widgets/builtin) and the states from each one's readings and preview, so a new widget or size is there without changing the gallery. To add a state, add it to [gallery/states.ts](gallery/states.ts).

`npm run gallery` takes a picture of each widget into `screens/gallery/`, in the light colors. Name some widgets to take only theirs, and add `--look dark`, `--look night` or `--look all` for other colors: `npm run gallery -- battery tank --look all`.

## Checks

CI runs `npm run check`, `npm test`, `npm run build`, `npm pack --dry-run` and a dry run of the [demo's](#demo) deployment in one job, and `npm run test:e2e` in three others that each take a third of the tests. The first builds and tests as the [Signal K plugin registry](https://github.com/SignalK/signalk-plugin-registry) does for a release's score: with no network, nothing under `/home` to write to, and 60 seconds for all the unit tests. The [native apps' tests](.github/workflows/native.yml) run on a pull request or a push to `main` that can affect them, which [affects-native.sh](scripts/affects-native.sh) decides: an app's `parity.md` or README alone doesn't run them. A change to the cases in [test/contract/saved](test/contract/README.md#what-the-web-saves) runs both apps' core tests, which the workflow itself decides. The iOS app isn't tested again [when the same files have passed](docs/native/ci-mac.md#what-runs). It also checks that `package-lock.json` and `demo/package-lock.json` match their `package.json` and only name packages from npm, that workflow actions match their lockfile, and runs Signal K's shared [plugin CI](.github/workflows/plugin-ci.yml), which installs, builds and tests the plugin on Linux x64 and arm64. A pull request that changes only the native apps, their tools, the demo or the docs skips the browser tests and the plugin CI. [affects-web.sh](scripts/affects-web.sh) decides. Everything for the web UI runs on every push to `main`.

## Previews

Every push to `main`, and every pull request from a branch of this repository, is published to [pkg.pr.new](https://pkg.pr.new) so it can be installed on a Signal K server before it's released. Pull requests from forks get no preview.

To install the latest from `main`, run this in your Signal K configuration folder (usually `~/.signalk`) and restart the server:

```sh
npm install https://pkg.pr.new/signalk-ui@main
```

To try a pull request, put its number in place of `main`, such as `signalk-ui@123`. A comment on the pull request has the command for its latest commit.

To go back to the released version, run `npm install signalk-ui@latest` in the same folder and restart.

## Demo

https://signalk-ui-demo.brandon-782.workers.dev is this UI in front of [Signal K's demo server](https://demo.signalk.org), so anyone can try it without a boat. The [Demo workflow](.github/workflows/demo.yml) deploys it on every push to `main`, then runs [demo/check.mjs](demo/check.mjs) against it.

A Cloudflare Worker, [demo/worker.mjs](demo/worker.mjs), stands in for the plugin: Cloudflare serves the built UI at `/ui/`, the Worker lists Home's photos, and every other request goes on to the demo server.

The Worker signs visitors in to that server's public account, `demo`, unless they have signed out. Everyone shares the account, so the Worker calls it read-only, and the UI keeps each visitor's dashboards and settings in their own browser. That is only what the Worker tells the UI: the server lets the account save, so what other apps save is shared. The account isn't an admin, so Plugins and most of Settings stay closed.

`npm run demo` builds the UI and runs the Worker at http://localhost:8787, against the same demo server. Wrangler, Cloudflare's tool, has a [package of its own](demo/package.json), because it doesn't install on every computer that can run Signal K.

The workflow needs a `CLOUDFLARE_API_TOKEN` secret that can edit Workers scripts, and the account's ID in a `CLOUDFLARE_ACCOUNT_ID` variable. Both go in the repository's `demo` environment, which should allow deployments from `main` only.

## Pull requests

Run the tests for what you are changing, and say in the description what ran. CI runs the full suites on each pull request that can affect them, so you don't need to. After changing the tests' own setup or their servers, run the full suite it affects.

- **The web UI or the plugin:** `npm run check`, `npm test`, and the browser tests of the pages you changed, such as `npm run test:e2e -- connections.spec.ts`. For something many pages use, run a few files near it.
- **A native app:** the tests in its README, for [iOS](ios/README.md) or [Android](android/README.md), that cover your change. Moving an app to newer shared files with `node scripts/native.mjs pin` changes that app too.

A web change doesn't need the native tests, and a native change doesn't need the browser tests.

- Commit `package-lock.json`, or `demo/package-lock.json` for the demo, with any dependency change, made with the npm that comes with the Node version in [mise.toml](mise.toml). CI regenerates the file with that npm and expects no difference.
- After adding a workflow or changing an action in one, run `gh actions-lock` and commit [actions.lock](.github/workflows/actions.lock) with it. Install it with `gh extension install github/gh-actions-lock`. If a Dependabot pull request fails the lockfile check, do the same on its branch.
- The lockfile doesn't cover the reusable workflow in [plugin-ci.yml](.github/workflows/plugin-ci.yml). Review what changed in Signal K's copy before moving its commit.

### Signal K paths

Never ignore metadata stored in Signal K. The unit, decimals, range, name and limits stored for a value are someone's choice, so every place that shows the value follows them. A default, a rule in the design guidelines or a tidier look never wins over them. Only a setting made on one widget does, for that widget. An [emergency](docs/specs/notifications.md#where-each-priority-starts) is the one exception: it sounds even where its sound is disabled.

Never hard-code a Signal K path, or a name, unit, range or behavior for one. What a value is and how to show it come from its metadata, so a value from a plugin works as well as a standard one, and people can correct it in one place for every app.

Where Signal K's metadata has a gap, fill it in [src/data/metadata.json](src/data/metadata.json), by path and in Signal K's own format:

- It holds defaults only. Whatever is stored for the value wins, field by field, and nothing in the file is saved to Signal K.
- Read a value's metadata through `withDefaults`, so every screen has the same defaults.
- A `displayFormat` applies to its `targetUnit` only. It replaces the one decimal Signal K's own presets give every angle, and the server marks what is stored for the value in `displayUnits.override`.
- A default is something true of most boats that makes a widget work before anyone sets it up.
- Take a range from the instruments sold for that value or from a manufacturer's figures, and add the source to [docs/research/widgets-and-dashboards/gauge-ranges.md](docs/research/widgets-and-dashboards/gauge-ranges.md). Don't estimate one.
- Run `npm run tokens` after changing it. The native apps learn from it which angles have a side.
- Add what is missing to [docs/server-issues.md](docs/server-issues.md), so the default can move to Signal K and leave the file.

When someone may need it another way for one widget, add a setting to the widget too.

Paths already in the code are not an example to follow.

### Design

A change to what people see or touch follows the [design guidelines](docs/design/README.md). Feedback on a screen goes back into them as a rule that holds everywhere: sharpen the rule it belongs to, or add one when it fits none, in the same pull request as the fix.

### Performance

[docs/performance.md](docs/performance.md) says what the project holds a page's cost to, and how to measure it. A change meant to make a page cheaper, or one that adds motion, a subscription or work for each message from the boat, runs `npm run perf` on the pages it touches before and after and says in the description what it measured. Keep that document's figures and its list of what costs too much in step with the change.

### Screenshots

A pull request that notably changes what people see or touch includes screenshots of it in the description. A reviewer should be able to judge the change without checking out the branch.

- Show each new or changed screen and state, such as empty, loading, failed and editing, not only the one that looks best.
- Show it at phone width and at tablet or laptop width when the layout differs between them.
- Show dark or night mode when the change touches color.
- Put a before and an after side by side when the change alters something that already exists.
- Use a short recording in place of a screenshot for motion, dragging or a sequence of steps.
- `npm run screens -- '#/data' '#/settings'` takes pictures of the screens you name at phone, tablet and wide widths, and puts them side by side on a sheet in `screens/`. [scripts/screens.mjs](scripts/screens.mjs) says how to choose the colors, and how to take a state that needs some steps first. Give the sets from before and after a change a folder each, with `--out`.
- For a change to a widget, `npm run gallery -- battery` takes a picture of it in [every state](#widget-gallery). It takes `--out` too.
- Take them from the branch as it stands, and replace them when later commits change what they show.

Changes nobody would notice by looking, such as a refactor, a test or a one-pixel fix, don't need one. When unsure, include one.

### Feature pages and the README

Each feature has a page in [docs/features](docs/features) that says what it does, with pictures. The [README](README.md) says what this UI is for and how it differs from the stock admin UI, and links to those pages. Its own pictures show only what is true of every feature: the screen sizes, the colors and the photo background.

- A pull request that adds or changes a feature updates that feature's page, and takes the page's pictures again if they changed.
- It leaves the README alone, unless something the README says or shows would otherwise be wrong.
- [scripts/screenshots.spec.ts](scripts/screenshots.spec.ts) takes every picture, and names each after the page it's on. `npm run screenshots -- -g "Settings:"` takes one page's.
- No picture is taken by hand. To add one, add a test to the script. To stop using one, delete its test and its file.

## Review checks

What to look for in this project, besides what any review covers:

- **A check before something that can't be taken back.** Where an app asks Signal K again before it restarts it or changes something for everyone, follow what happens when that question fails, comes late or is overtaken. Unless the answer is current, and is the kind of answer that was asked for and not a page from a proxy, nothing may be sent.
- **The way back from a web app's page.** Where a phone app loads a web app's page again, follow it from a page someone reached later, and from an address with a part after #, as well as from the first page. Try it after a form that failed, one still on its way and one that was answered.
- **Where else a schema says it.** Where code reads one keyword of a plugin's schema, such as `required`, `type` or `default`, check the other places JSON Schema lets the same thing be said: inside `allOf`, `anyOf`, `oneOf` and `if`/`then`/`else`, and by `const` or `enum` in place of `type`.
- **A case that can't occur.** Before reporting an unusual path, ID or name, check that the specification and the server allow it, as [Fixes](#fixes) says. Report code written for one that they don't.
- **What is refused.** Where code decides whose requests go through, such as the preview passing a request on to Signal K, look for a test of the request that must be refused as well as of the one let through.

## Releases

This is how the web UI is released. The native apps have [their own nightly builds](docs/native/releasing.md).

The version in `package.json` is the version that gets published. The [Release workflow](.github/workflows/release.yml) runs when a GitHub release is published, checks that its tag matches that version and is higher than the one on npm, and publishes with npm trusted publishing. It never writes to `main`.

1. Open a pull request that runs `npm version <version> --no-git-tag-version`, which updates `package.json` and `package-lock.json`, with the checklist below done.
2. Merge it once CI passes.
3. Publish a GitHub release from that commit on `main`, tagged `v` and the version, such as `v1.2.3`. Write the title and notes for the people who use it, following the [release notes guidance](https://github.com/openwatersio/.github/blob/main/docs/agents/releases.md#release-notes).
4. Check that the workflow passed and that `npm view signalk-ui version` shows the new version.

Prereleases aren't published. Use a [preview](#previews) for those.

Before each release:

- [ ] Review the specs and plans from this release cycle, and any carried forward.
- [ ] Move lasting guidance into the core docs or [docs/features](docs/features), and put what people will notice in the release notes.
- [ ] Delete the specs and plans that are built and merged, and trim the roadmap to what remains.
- [ ] Take the pictures in the README and the feature pages again with `npm run screenshots`, look at each one, and reread the README and those pages against what the UI does now.
- [ ] Have a person review those changes in the release pull request.
- [ ] Install the preview on a real boat's server, and try installing a plugin, restarting and uninstalling.
