# Signal K UI plan

A replacement for the Signal K admin UI, starting with its weakest part: finding, installing and configuring extensions. It installs as a plugin on a released Signal K server and runs beside the stock UI until people choose it.

Admins decide what gets installed on a boat, so the first release has to win them. Once they use it every day, it can become the place captain and crew run the boat, and a UI that extensions build on.

This is a plan for a prototype. Where things live is in [structure.md](structure.md), and how it looks is in [look.md](look.md). If this plan disagrees with them, they win.

## Two needs come first

1. It doesn't hurt to look at.
2. I can find what I'm looking for.

## Stages

Nothing is published until it covers most of the stock admin UI: the "must" rows of the [parity table](research/01-admin-ui.md#parity). Until then, testers run it from the repository.

| Stage | Delivers | Done when |
| --- | --- | --- |
| **1. Extensions** | What's installed, adding more, and their settings, in one place | Admins prefer it to the stock pages |
| **2. Full admin** | Data, Settings and Notifications | Testers go a month without opening `/admin/` |
| **3. The boat** | A Dashboard people can customize, and places for extensions to add to it | It can be the default Signal K UI |

Stages 2 and 3 are outlines. What testers say about each stage shapes the next.

## Stage 1: Extensions

Today, installing, setting up and turning on one plugin takes about nine steps over three or four pages. Here it happens in one place, and each extension has one page for its settings, status, updates and log.

### What it has to handle

| Case | Why it's hard |
| --- | --- |
| **Long settings** | One plugin has 241 fields. Errors have to show next to the field, and Save has to be easy to find |
| **Settings screens made by the extension** | 44 packages have one, including App Dock, which comes with the server. Some only work with React 16, and those link to the stock UI |
| **Restarts** | The server only loads new extensions when it starts. The restart has to be clear, shared between several installs, and bring you back to where you were |
| **Servers that can't restart themselves** | The server refuses when security is off, and some setups have nothing to start it again |
| **A big catalog** | About 760 packages. 319 have no display name, and only 96 have download numbers, so popularity can't drive the order |
| **No internet** | What's installed, and its settings, still work |

Existing extensions work without their authors changing anything. Settings the form doesn't recognize are kept, not dropped.

### Steps

1. **Design the hard cases.** Clickable designs for the table above, for phone and tablet. No production code until these are agreed.
2. **Test against real extensions.** Open and save the settings of the 100 most relevant ones unchanged, and compare the results. Try every custom settings screen. Try install and restart on a Raspberry Pi, in Docker, and on a server without security.
3. **Build what's installed:** the list, an extension's page, its settings, and on/off.
4. **Build adding more:** the catalog, install, restart, update and uninstall.

Steps 1 and 2 can overlap, because what breaks in testing feeds the designs.

Stage 1 links to the stock UI for everything else.

## Stage 2: Full admin

Everything else in [structure.md](structure.md). The "must" rows of the [parity table](research/01-admin-ui.md#parity) come first, because people won't switch while they still need the stock UI for everyday jobs.

Notifications comes after those. The stock UI has nothing like it, so it's where this UI can show what it adds.

## Stage 3: The boat

The Dashboard starts as the app list and grows into something people can customize. Its milestones are in [dashboard.md](dashboard.md). KIP and Skip are a good guide to what people want: gauges, wind, batteries, tanks, switches, trends and night mode.

Extensions can add to it. How they do that is open. Skip ([skip#744](https://github.com/halos-org/skip/issues/744)) and Plotter Extensions ([#2773](https://github.com/SignalK/signalk-server/pull/2773)) are working on related formats worth sharing.

## How it's built

- **An ordinary Signal K plugin.** The prototype needs no server changes.
- **[shadcn](https://ui.shadcn.com)**, which brings React and Tailwind. See [why](look.md#choosing-a-design-system).
- **Colors, corners, spacing and type are set in one place**, so light, dark and night work from the start and themes can come later.
- **Custom settings screens run in their own frame**, with React 19 and the Bootstrap styles they expect. Their styles then can't affect the rest of the UI. The frame separates styles and scripts, and is not a security boundary.
- **One module talks to the server.** The admin endpoints are undocumented and can change.

Devices, in priority order: tablet, phone, laptop, fixed helm display.

Current browsers only: Safari 16.4, Chrome 111 or Firefox 128 and later, which is what Tailwind 4 needs.

## Testing

- **Extensions:** the settings and custom screens from step 2, on every change.
- **Full flow:** install, restart, set up, turn on, update and uninstall, against the current released server.
- **Accessibility:** readable contrast in every theme, and full keyboard use.
- **Speed:** on a Raspberry Pi with 30 or more extensions, and on a real tablet and phone.

## Risks

| Risk | Response |
| --- | --- |
| The stock UI improves the same screens, since it's under active development | Share designs early, and offer useful parts upstream |
| Unusual settings don't work | Test real extensions first, and link to the stock page for any that fail |
| A bug damages an extension's settings | Compare before and after in tests, and keep a copy of the last settings |
| Two admin UIs confuse people | Link between them clearly, and store nothing in a new place |

## Server changes to propose later

1. Load new extensions without a restart
2. A setting for which UI opens first
3. A smaller, faster catalog ([#3463](https://github.com/SignalK/signalk-server/issues/3463), [#3295](https://github.com/SignalK/signalk-server/issues/3295))
4. Connection types described as data, so a second UI doesn't have to copy the forms
5. Labels on every log line, so logs can be filtered by extension or connection

## Open decisions

| Decision | Proposal |
| --- | --- |
| License | Apache-2.0, like the server |
| Name and address | Working name `signalk-ui`, served at `/ui` |
| When to tell the Signal K maintainers | With the designs from step 1, before building |

## Research

- [Stock admin UI](research/01-admin-ui.md): every page, its jobs and its problems
- [Signal K UI ecosystem](research/02-signalk-ui-ecosystem.md): KIP, Skip, Freeboard-SK, App Dock and the app store
- [Platform constraints](research/03-platform-constraints.md): what a plugin can do on today's server
- [Comparable platforms](research/04-comparable-platforms.md): Home Assistant and others
- [Marine displays](research/05-marine-displays.md): Zeus, Garmin, Raymarine, Victron and OpenBridge
