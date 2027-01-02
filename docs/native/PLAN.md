# Native apps plan

Fully native Signal K apps for iOS and Android with the same features as the web UI. iOS is SwiftUI with Liquid Glass. Android is Jetpack Compose with Material 3. The web UI leads: it settles what a feature does, and the native apps follow it, each in its platform's own way.

How the design carries over is in [design-system.md](design-system.md). This page covers what gets built, in what order, and how the apps stay in step with the web.

## What the apps are

- **The same product.** The same places, names, wording and rules as [structure.md](../structure.md) and [home.md](../specs/home.md). Someone who knows one knows the others.
- **Native, not a wrapper.** Every screen of ours is built from the platform's own controls. Web views show only what is a web page already: the boat's web apps, plugins' own settings screens, and plugin READMEs. The web UI's Settings open in one too, until the apps have theirs.
- **Any Signal K server, and several of them.** One app holds every boat someone uses. The apps talk to the server, not to this plugin. Without the plugin there are no Home photos, and no alerts away from the boat.
- **Phone and tablet from the start.** The web UI's order is tablet, phone, laptop, helm display.

### What native adds

These have no web equivalent, so the native apps lead on them:

- [Several servers](#several-servers) in one app
- [Alerts](#alerts) that sound when the app is closed and the phone is on silent, and later Live Activities
- Finding servers on the network. Signal K announces itself as `_signalk-http._tcp` or `_signalk-https._tcp`
- Signing in once for each server, kept in the Keychain or Android Keystore
- Requesting access as a device, so nobody types a password and an admin can revoke it

## Several servers

One server is open at a time, and alerts come from all of them.

- **A list of servers,** each named after its boat, with whether it can be reached and its most urgent notification. People add one by finding it on the network or typing an address, and can rename or remove it.
- **Switching takes two taps** from any main page. The app opens on the server used last.
- **A server can have several addresses.** The same boat is `signalk.local` aboard and a public name or VPN address from home. The app tries them and uses the one that answers, so a boat is never listed twice.
- **Everything belongs to one server:** the sign-in, what the person may do, its certificate, and what the app has cached. Home and Preferences are already kept on the server, so they follow.
- **Appearance belongs to the device.** Automatic follows the server that is open.
- **An alert names its boat,** and tapping it opens that server at that notification. When another server raises an alarm while the app is open, it shows over the current one.
- **The app checks which boat it reached before it sends a sign-in.** Many boats use `signalk.local` or `192.168.1.10`, and one boat's token must not go to another. The check uses the vessel's own ID, and the certificate where there is one. A server names its vessel in the first message of the live connection, even to someone it won't let in, so the app reads that before it sends anything. A server that doesn't say never gets the sign-in. When the device changes networks, the check starts over. Each address keeps a sign-in of its own, so a new address that claims to be a known boat has to ask, and so does one whose certificate someone trusts anew. A host is reached one way: HTTPS takes the place of plain HTTP there and never the reverse, and when a remembered certificate changes the app stops. A certificate the device itself trusts for that name may take its place, since that proves more. What remains is a deliberate impostor at a plain HTTP address someone already uses, since a boat announces its ID to everyone nearby. Only a certificate stops that.

In code, everything about a server lives in one object that is passed to the screens, and nothing is global. That also leaves room for two servers side by side in two iPad windows.

## Alerts

An alarm has to reach someone who is asleep, with the phone locked and on silent. What counts as urgent, and how an unanswered notification gets louder, is settled in [notifications.md](../specs/notifications.md). The native apps follow the same ladder from the same test cases. How each level looks and sounds is in [design-system.md](design-system.md#alerts).

### Two routes

| | Aboard, on the boat's Wi-Fi | Away |
| --- | --- | --- |
| **iOS** | [Local Push Connectivity](https://developer.apple.com/documentation/networkextension/local-push-connectivity): iOS keeps a small part of the app running and connected while the phone is on a Wi-Fi network the person chose | Apple's push service |
| **Android** | A foreground service that keeps the connection, with a permanent notification | Firebase Cloud Messaging |
| **Needs internet** | No | Yes, on the boat and on the phone |
| **Needs our plugin** | No. The phone listens to Signal K itself | Yes, to notice the notification and send it |
| **Needs a service we run** | No | Yes, a relay |

Aboard comes first. It covers an anchor dragging at night, it works offshore, and nobody has to run anything.

**The relay** is there because only the holder of the app's push keys can send to it, and those can't ship in a plugin. It passes messages on and keeps as little as it can. The plugin encrypts the text, so the relay can't read it. The plugin holds the list of phones, since Signal K has no place for one. That list is about phones and not notifications, so Signal K still holds every fact about a notification.

A notification that arrives by both routes shows once.

### What Apple and Google have to allow

| | Needs | If refused |
| --- | --- | --- |
| Critical alerts | An [entitlement from Apple](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.usernotifications.critical-alerts), and the person's permission | Time-sensitive notifications, which get through Focus but not the silent switch |
| Local Push Connectivity | [A second entitlement](https://developer.apple.com/contact/request/network-extension-app-push-provider), meant for networks without internet | Alerts only where the boat has internet |
| Android foreground service | A declaration to Google Play, with a video. The `connectedDevice` type covers devices reached over a network | The `specialUse` type, which is also reviewed |
| Android alarm over the lock screen | The person's permission, since this isn't an alarm clock app | A notification with the alarm sound |

Apple's answers can take weeks or never come. The requests go in once there is a working app to show, and need the permanent app ID. Everything else about notifications is built without waiting: the first release can go out with time-sensitive notifications and without critical alerts or Live Activities.

### Saying what will work

A phone that quietly stopped listening is worse than one that never promised.

- **Each server shows whether alerts reach this phone now,** aboard and away, and when that was last confirmed.
- **A test button** sends a real alert through the real route.
- **Losing the boat is an alert too.** The phone says so when it loses the connection while still on the boat's Wi-Fi. For away, the relay can notice that a boat has gone quiet. Without that, a flat battery looks like a calm night.
- **Never the only alarm.** The app and the store listings say so.

### Live Activities

An anchor watch is the first one: distance from the anchor, the limit, and depth or wind, on the lock screen and in the Dynamic Island. Android's equivalent is a Live Update, from Android 16.

- It starts when someone sets the anchor and ends when they raise it. Android asks that these come from something the person started.
- **iOS ends one after [eight hours](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities),** which is shorter than a night at anchor. A push can start a new one. The alarm never depends on it.
- Whether the Local Push part of the app can update one without internet is unknown and has to be tried. Otherwise it needs the relay.
- The anchor watch itself belongs to a plugin, so this depends on the data that plugin publishes.

[WilhelmSK](https://github.com/sbender9/signalk-push-notifications) already does both routes with Signal K, and is building the anchor activity. Its plugin is Apache-2.0, so its design is worth following. Its relay serves its own app.

## One repository

The apps live in this repository, beside the web UI.

| Folder | Holds |
| --- | --- |
| The root, as it is | The web UI, the plugin, the tokens and the contract cases |
| `ios/` | The iOS app |
| `android/` | The Android app |

All of it is [Apache-2.0](../../LICENSE), with no contributor agreement, so code can move between the web and the apps in either direction. The license doesn't cover the Signal K name or logo.

The whole job is keeping three UIs in step, and one repository makes that easier:

- A change can carry the web, iOS and Android together, with one review.
- Tokens, contract cases and docs are simply there. Nothing is copied or published between repositories.
- The parity list is checked against the real routes, in the same commit.

What it costs, and the answer:

| Cost | Answer |
| --- | --- |
| The apps in the npm package | The package lists its files, so the plugin ships without them |
| Slow Mac builds on web changes | Each app's CI runs only when its folder changes. One small job always reports, so required checks don't hang |
| A web change breaking the apps' tests | Each app tests against the contract as of its own [pin](#the-pin-and-the-parity-list), so web work never waits for native |
| Releases | App tags are `ios-v1.0.0` and `android-v1.0.0`. The npm release workflow ignores them |
| Web tools reading native code | `ios` and `android` join the ignore lists for Prettier and Oxlint |

The relay, when it comes, is a service and not an app, and gets a repository of its own.

## How they're built

| | iOS | Android |
| --- | --- | --- |
| UI | SwiftUI | Jetpack Compose, Material 3 1.5 |
| Oldest version | iOS 26.1. Liquid Glass came with 26, and showing the slot above the tab bar only when there is something to say with 26.1 | Android 8 (API 26) |
| Built for | iOS 27 SDK | API 37 |
| Language | Swift 6 | Kotlin |
| Project | A committed Xcode project, as the Open Waters standards ask | Gradle with a version catalog |
| Logic | A Swift package with no UI, so its rules are tested on Linux too. Talking to a server needs a Mac | A plain Kotlin module with no Android in it |
| Network | `URLSession` | OkHttp |

The iOS app gets two extra parts that run on their own: one for Local Push, and one for widgets and Live Activities. An iPad that can't run iOS 26.1 keeps the web UI.

Each app has the same four parts, named after the web's folders so that a change in one is easy to find in the others:

| Part | Does | Web equivalent |
| --- | --- | --- |
| Server | The only code that talks to Signal K: requests, the live connection, sign-in | [src/server](../../src/server) |
| Core | Rules with no screen: units, the data tree, plugins, Home's layout, the choice of colors | [src/data](../../src/data), [src/plugins](../../src/plugins), [src/home](../../src/home), and the logic in [src/settings](../../src/settings) and [src/app](../../src/app) |
| Design | Tokens and the few shared views the platform doesn't have | [design/tokens.json](../../design/tokens.json), [src/components](../../src/components) |
| Screens | One file for each page | [src/pages](../../src/pages) |

There is no shared Kotlin or C core. The rules are small, and a shared test suite keeps them equal without putting a foreign library under one of the apps.

### The hard parts

| Part | Why | Approach |
| --- | --- | --- |
| **Alerts with the app closed** | Both platforms stop background work, and both have to approve the ways around it | The two routes in [Alerts](#alerts) |
| **Plugin settings forms** | They come from any JSON Schema a plugin author wrote. One plugin has 241 fields. The web uses a library, and neither platform has an equal | A native form for the common shapes, checked against the settings of real plugins. A schema it can't show in full opens the web form in a web view. Fields it doesn't know survive a save |
| **Plain HTTP on a boat network** | Both platforms block it by default | iOS: allow local networking. Android: allow plain HTTP in the network security config. A server reached by a public name needs HTTPS |
| **Self-signed certificates** | Common on boats that turn SSL on | Show the certificate once, remember it, and refuse if it changes |
| **Boat Wi-Fi without internet** | Android keeps mobile data as the default network, where no boat can be reached | The Android app ties itself to Wi-Fi or Ethernet when there is one, unless a VPN is the default. Tried on an emulator, not yet on a phone |
| **Local network permission** | iOS asks for it. Android 17 [blocks the local network](https://developer.android.com/privacy-and-security/local-network-permission) until it is granted, and a blocked connection just times out | Explain before asking. Offer Android's own service picker, which needs no permission for the server it finds. Tell "not allowed" from "not there" |
| **Web apps signed in** | The server's web apps use a login cookie | Put the token in the login cookie, in a web view store that belongs to that server only. A token from requesting access works the same way. The cookie is taken out whenever the device may have changed networks, until the boat has been checked again. It reaches every port of that host, as in a browser. Signing out clears everything the web apps saved, since some keep a sign-in of their own. So does trusting another certificate, since another server may be there now |
| **Single sign-on** | It ends with a cookie in the system browser, which the app can't read | Offer "Request access" on those boats |
| **Night colors** | Neither platform has a red mode, and parts of the screen belong to the system | See [Night](design-system.md#night) |

### What stage 1 has shown

| Question | Answer |
| --- | --- |
| Is the right boat recognizable before signing in? | Yes, from the live connection, on a locked server too |
| Can a web app be signed in? | Yes, with the token as its login cookie, for a password and for an approved device |
| Does Night reach a web app? | Yes on both. A page that is white turns bright red, so it helps only as much as the page is dark |
| Can Android sound an alarm while locked? | Yes in an emulator: within about 2 seconds, and in deep Doze too. It keeps the processor awake, and what that costs the battery is unmeasured |
| Can iOS, without Local Push? | Only for about half a minute after the app leaves the screen. A time-sensitive notification does reach the lock screen |
| Does requesting access work? | Yes, including when the app is closed meanwhile. The server keeps requests in memory, so one is lost when it restarts, and the app says so |

Only real devices can answer the rest: whether an alarm wakes someone, a whole night in Doze, a maker's own battery manager, Night in the dark, and finding a boat over Bonjour aboard.

### App review

- Apple wants more than a repackaged website, and allows web apps shown inside an app under conditions. The core screens are native for this reason too. The rules are in [platform constraints](../research/signal-k/platform-constraints.md#native-app-and-store-rules).
- Reviewers have no boat. Each app has a sample boat, which is also the way to try it without a server.

## Staying in step

### One contract

| What | Where | How the apps use it |
| --- | --- | --- |
| Colors and other tokens | [design/tokens.json](../../design/tokens.json), which also generates [tokens.css](../../src/styles/tokens.css) | Each app generates its own colors from the same file. Nobody copies a hex code |
| Rules | `test/contract/*.json`: inputs and expected results for units, the data tree, names, search, colors, layouts and schemas | All three run the same cases |
| Names, short lines and categories for plugins | [starter-set.md](../../src/plugins/starter-set.md) | Bundled when the Android app is built. iOS bundles them once it has Plugins |
| The built-in widgets | [src/widgets/builtin](../../src/widgets/builtin), in the format [widget.schema.json](../../src/widgets/widget.schema.json) describes, and [widgets.json](../../test/contract/widgets.json) for which values each draws at a size | Copied to `contract/widgets` in each app. Both apps draw from them, through `npm run tokens` |
| How notifications get louder | [ladder.json](../../test/contract/ladder.json) | All three run the same cases |
| Pages | The routes in [App.tsx](../../src/app/App.tsx) | Each app's parity list has a row for every one, and CI fails if one is missing |
| Behavior and wording | The docs, and the pages themselves | Read by whoever ports the change |

The web's unit tests hold most of these cases already, written in TypeScript. Moving their tables into JSON is the first piece of work.

### The pin and the parity list

Each app has two files:

- **`upstream.lock.json`** names the web commit the app matches. `contract/` beside it is a copy of the tokens, the built-in widgets and the contract cases from that commit, so an app builds without the web's tools. Its core tests also read [test/contract/saved](../../test/contract/saved), the cases about what the web saves, where they are.
- **`parity.md`** has a row for each page and behavior, with one of four states: **done**, **behind**, **different on purpose** with the reason, or **web only** with the reason.

`node scripts/native.mjs pin ios <commit>` moves a pin, and `npm run tokens` then writes that app's colors. The pin moves only in a pull request that brings the app up to that commit. So the pin always answers "how far behind is it?" Moving it brings in the new tokens and cases, and CI checks that the copy is what the pinned commit holds.

Merge a pull request that moves a pin with a merge commit. Squashing or rebasing replaces the commit the pin names, and `check` then fails on every pull request after it.

A web pull request can bring the apps along and move the pins itself. It doesn't have to.

### The loop

A small script runs on the Mac Studio every 30 minutes, around the clock. It uses no model until there is something to do.

1. **Check.** Look for changes on `main` since each app's pin, outside `ios/` and `android/`. If there are none, stop.
2. **Wait for quiet.** Start once `main` has had no push for an hour, or the oldest unported change is a day old. This UI can merge several pull requests in a morning, and porting each one alone would build things that are replaced by lunch.
3. **Sort.** Read everything between the pin and `main`, and sort each change: tokens or contract cases, which mostly carry over by themselves; a change to port; web only; or a question. What Plugins lacks in each app waits until its stage.
4. **Build.** One Claude run for each app, one after the other, because the Mac's memory is shared.
5. **Check it.** Contract tests, UI tests, and screenshots beside the web's, on phone and tablet, in light, dark and night.
6. **Review.** Run the Open Waters review, and fix what it finds.
7. **Open a pull request** that moves the pin and updates the parity list. If one is already open, add to it. There is never more than one for each app.

Once a week it also compares the whole parity list with the app, tries the current Signal K server, and looks at new versions of the platforms.

**When it stops and asks.** A change with no obvious native form, anything that deletes data or touches security in a new way, a new dependency, or the same failure twice. It carries on with everything else.

**What it can't do.** Merge without permission, publish to a store, change anything outside `ios/` and `android/`, or read signing keys, which GitHub gives only to an upload from `main`. Our own Mac runs those uploads in a [virtual Mac](ci-mac.md#the-signing-keys), and the account that runs it could read them, so this job runs under another account. It acts on what is merged to `main`, never on text in issues or pull request comments from outside.

**If it breaks.** An app more than three days behind, or two failed runs in a row, sends a notification. One file on the Mac pauses it.

The loop is a job on the Mac and not an open Claude session, because a session's schedule ends after 30 days or when the session does.

## Stages

| Stage | Delivers | Done when |
| --- | --- | --- |
| **0. Foundations** | `tokens.json`, the contract cases, the two app folders with CI, and the toolchains | All three run the same contract cases, and the web UI looks the same as before |
| **1. One slice, both apps** | Adding and switching servers, signing in or requesting access, the menu, Home opening web apps, tapping down through Data to a live value, and all the appearances, on phone and tablet. Beside it, a trial of an alarm reaching a locked phone | You have used both on real devices and agree with the design. **Nothing else is built until then** |
| **2. Data on tablets** | One layout for Data on tablets, chosen by trying two or three on real ones with a large boat's data. Then all of browsing in that layout: search, the source filter and other vessels | You have picked the layout on a real iPad and Android tablet, both apps browse everything the web does, and it is settled whether the web changes too |
| **3. Notifications and alerts aboard** | The Notifications page, the ladder, alerts as loud as each platform allows without special approval, acknowledging from the lock screen, and showing whether alerts work. The requests to Apple | A phone locked for a night on Wi-Fi without internet gets a test alarm. On silent too, once Apple allows it |
| **4. Catch up** | Values' settings and alarm limits, Preferences and Settings | Every row of the parity list outside Plugins is done or explained, at one web commit |
| **5. The loop** | The script, its limits and its notifications | It has carried a week of web changes without help |
| **6. Alerts away, then Live Activities** | The plugin's part, the relay, and the anchor watch. Can follow the first release | An alarm on the boat reaches a phone ashore |
| **7. Stores** | Listings, the sample boat, privacy answers, review | Public, no earlier than the web UI's own first release |
| **8. Plugins** | The list, installing, updating, and settings forms | The web's Plugins redesign is merged, and every row of the parity list is done or explained |

- **Plugins is last** because the other screens matter more to most people. Android has its first part: an admin has Plugins in the menu, with the installed list and each plugin's page, where it is enabled or disabled. Installing, updating, and a plugin's settings, data, log and About open the web UI's pages. iOS leaves Plugins out of the menu, and its Settings links to it in the web UI. Home shows the web apps already installed on both.
- **Data on tablets is a design of its own,** because the web's doesn't carry over. The web shows a column for every level and scrolls sideways to the earlier ones, with no limit on how deep it goes. A native tablet layout stops at three columns, and the main menu can take one. Phones aren't affected: both show one level at a time. Until this stage, tablets browse Data as phones do.
- **The first layout to try has a fixed number of columns:** groups such as Electrical, then everything in the chosen group under headings such as "House battery", then the value. A group with hundreds of values is the risk, so it is compared with one closer to the web's columns.
- **Data's layout is chosen for the web as well,** so the apps don't copy a page that is about to change. The web follows the result instead of leading it.
- **Data comes before Notifications** because a notification opens the value it's about.
- **Widgets come in three steps.** Home shows them among the apps in four columns. Both apps draw every kind from the same definitions as the web. Each of the [dashboards](../specs/home.md#dashboards) is a place in [the main menu](../specs/navigation.md). Next comes arranging them. Widgets on the phone's own home screen follow.
- **Testers get a build each night** from stage 2 on, as [releasing.md](releasing.md) says, so each layout and alert is tried on real phones as it is built.
- **Stage 3 follows the web's ladder.** Its rule and its clock are in [ladder.json](../../test/contract/ladder.json), and both apps run the same cases. The web's sounds and the settings for them are described in [Notifications](../features/notifications.md#sound).
- **In stages 2 to 4 the pin moves by hand,** once per area. Starting the loop sooner would have it chase the web and the backlog at the same time.
- **Stage 1 answers the risky questions on purpose:** plain HTTP, the permission prompts, recognizing the right boat, the web view's sign-in, Night, and alerts. Local Push on iOS can't be tried until Apple allows it, so stage 1 tries Android's route and iOS's notifications without it.

## Testing

- **Contract cases** on every change, in seconds.
- **A real server.** UI tests sign in to a Signal K server with sample data, as the web's browser tests do.
- **Two servers at once,** including two with the same address on different networks, and an alarm from the one that isn't open.
- **Alerts overnight,** on real phones, on silent, in Low Power Mode, with the Wi-Fi dropping and the server restarting. Count the ones that didn't arrive.
- **Real plugins' settings,** in stage 8. Open and save each one unchanged, and compare.
- **Accessibility.** VoiceOver and TalkBack, the largest text sizes, reduced motion and transparency, and contrast in each appearance.
- **Real devices** for what a simulator can't show: Bonjour on a boat network, Night in the dark, and glass in sunlight.

## What has to be in place

| Needed | State |
| --- | --- |
| Xcode 27 and a simulator on the Mac Studio | Installed |
| Android SDK and an emulator on the Mac Studio | Installed |
| GitHub's macOS machines | In use. They are free for a public repository |
| The app's permanent ID | `io.openwaters.signalk`, on both stores |
| The app's name | "Signal K", to be agreed with the project before the [store releases](releasing.md#the-name) |
| Critical alerts and Local Push entitlements | Requested in stage 3 from the Apple developer account |
| Real phones, and Wi-Fi without internet | Needed in stage 1. A simulator can't show whether an alarm wakes anyone |
| App Store Connect and Play Console entries, and the secrets for the nights | Needed for the [nightly builds](releasing.md) |
| Somewhere to run the relay | Needed by stage 6 |

## Risks

| Risk | Response |
| --- | --- |
| The web design is still moving | The gate after stage 1, batching in the loop, and porting only what is merged |
| Apple refuses an entitlement | The fallbacks in [Alerts](#what-apple-and-google-have-to-allow), and the app says plainly what it can't do |
| Someone relies on an alert that never comes | The status on each server, the test button, and an alert when the boat goes quiet |
| The relay is a service to keep running and pay for | It comes after alerts aboard, and holds almost nothing |
| Three UIs drift apart in small ways | The contract cases, the parity list and side-by-side screenshots |
| The loop produces more than anyone can review | One pull request for each app, with screenshots first |
| Signal K's admin endpoints change, since they are undocumented | One module talks to the server, and the weekly run tries the current release |
| "Signal K" in the name or logo needs the project's agreement | Being arranged with them. Without it the app gets a name and icon of its own, and keeps its ID |

## Open decisions

| Decision | Proposal |
| --- | --- |
| Who merges the loop's pull requests | You do, until the loop has run for a month. Then let it merge changes that only bring in new tokens or contract cases and pass every check |
| Who runs the relay | Open Waters |
