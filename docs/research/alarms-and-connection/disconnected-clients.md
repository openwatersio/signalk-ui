# Disconnected clients: what happens when Signal K can't be reached

Research for one strategy that the web UI and the iPhone and Android apps can share when they lose Signal K, or open without it. It asks what the server does about connections, what the standard admin UI, other apps and plugins do, what comparable products do, and what our three clients do today. It covers two cases: a connection that drops while someone is using it, and opening the app when the boat's server can't be reached. [Sections 8 to 12](#8-telling-the-reasons-apart) are a proposal for a decision, and nothing in them is built.

Two issues already hold parts of this. [Issue 203](https://github.com/openwatersio/signalk-ui/issues/203) asks the apps to say why a boat can't be reached, and [issue 202](https://github.com/openwatersio/signalk-ui/issues/202) asks for a secure way to reach it from ashore. This note is about the rules both of them fit into: which states there are, what stays on screen, and what a remote route has to look like to the rest of the app.

Researched 2026-12-27, from source code, package files and official documentation, linked inline. Nothing was run. A link with a commit or a version in it is the code that was read. A link to a documentation page is what its publisher says, as it stood that day. For apps with no public source, only the documentation was read. Signal K server is 2.38.2, the release of that day, and this repository is at `d5750c4b`. A sentence marked **Inference** is a judgment of this note's. [Section 13](#13-not-verified) lists what could not be checked, and [section 14](#14-how-this-was-searched) says how packages were found.

[Notifications](notifications.md) covers alarms in more depth, and [Platform constraints](../signal-k/platform-constraints.md) covers what a page served over plain HTTP can't do.

## Summary

- **Signal K sends the latest values after a reconnect, not what was missed.** A client that comes back gets one snapshot, each value with its original time. Nothing says that a value in it is hours old except that time.
- **A dead connection is found by whoever asks.** The server pings every 30 seconds. Our phone apps ping every 10. The web UI asks nothing, so it only knows once the browser reports the connection closed.
- **All three of our clients keep showing the last values as if they were live.** After 3 seconds a bar says "Can't reach Signal K. Trying again…", and every number on Home stays as it was, with no age and no change of look.
- **Only Android says that alarms can't be heard,** after a minute, and only with Alerts turned on. It says so wherever the phone is, so it also sounds when someone goes ashore.
- **Opening without the boat looks different on each client.** The iPhone app has a page that says so, the Android app shows a spinner under the bar, and the web UI usually can't open at all, because the server that is down is what serves it.
- **Other apps have worked on the parts.** Several mark each value old by its own age, one draws a red "?" over the boat, two sound an alarm when an anchor watch goes blind, and one disables its controls and says why.
- **Most remote access is brought by the owner,** as a VPN or a tunnel, and Signal K's own documentation recommends a VPN. Home Assistant, Victron and Plex add a second pattern: the device at home or aboard connects out to a relay, and the app treats that as another way to the same place.
- **Proposed:** one set of states for all three clients, an age on everything that isn't live, a plain statement that alarms can't be heard, no write that waits in a queue, and a boat with several routes of which a cloud service can later be one.

## 1. What the server does

### While connected

- **It pings every client every 30 seconds** and drops one that hasn't answered by the next ping ([ws.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/interfaces/ws.ts#L474-L521)). A phone that walked away can count as connected for up to a minute.
- **It answers any question on the live connection.** A message with an unknown `requestId` and `query: true` comes back with status 404 ([ws.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/interfaces/ws.ts#L756-L767)). **Inference:** a web page can't send a WebSocket ping, but it can ask this and learn the same thing, on servers people already have. The web UI already sends one to learn when every notification has arrived.
- **A slow client gets fewer updates, not older ones.** Past 512 KB waiting, only the latest value of each path is kept until the client catches up. Past 2 MB for 30 seconds, the server ends the connection ([BackpressureManager.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/BackpressureManager.ts#L11-L14)).
- **One network address may hold 30 connections** ([ws.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/interfaces/ws.ts#L285)). Behind a proxy, every client counts as the proxy unless `trustProxy` is set ([security](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/docs/security.md#L186)). A tunnel or relay that ends on the boat is such a proxy.

### After a drop

- **Nothing is replayed.** A new connection is sent the latest value of each path it subscribes to ([ws.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/interfaces/ws.ts#L1515), [subscriptionmanager.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/subscriptionmanager.ts#L509)), with the time the value was first reported ([streambundle.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/streambundle.ts#L268)).
- **The first message says which boat and which run of the server it is.** It carries the boat's ID, the boat's time and a `serverStartId` that changes with every start ([index.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/index.ts#L664-L672)). None of our clients reads `serverStartId`.
- **The server can mark values that stopped coming.** It replaces one with `null` and says what it last was and when. This is off unless an admin turns it on, and the plan is to turn it on in a later version ([staleness](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/docs/setup/staleness.md#L73)). It says nothing to a client that isn't connected.

### When it stops or restarts

- **It drops clients without a closing message by default,** because some of them reconnect after a dropped connection but not after a clean close ([settings](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/docs/installation/command_line.md#L45)). Our three clients reconnect after either.
- **While it stops, it answers new connections with status 503** and "Server is stopping" ([ws.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/interfaces/ws.ts#L970)).
- **It exits within 8 seconds and relies on something else to start it again** ([index.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/index.ts#L955), [serverroutes.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/serverroutes.ts#L519-L528)).
- **What was in memory is gone:** every value until it is heard again, requests for access ([requestResponse.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/requestResponse.ts#L64)), and who silenced or acknowledged an alarm ([notificationManager.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/api/notifications/notificationManager.ts#L66)).

### Signing in, and finding it

- **A sign-in is checked again about once a minute** while data flows, and a connection whose sign-in has ended is closed ([tokensecurity.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/tokensecurity.ts#L1521-L1537)). A browser's sign-in is renewed by requests in the second half of its life ([tokensecurity.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/tokensecurity.ts#L1796-L1810)), so a device that was away for longer has to sign in again.
- **It announces itself on the local network** with the boat's name, MMSI and ID ([mdns.js](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/mdns.js#L35-L44)). That is enough to tell someone else's boat from their own before connecting.
- **It has no remote access or cloud service of its own.** The documentation says "To reach the boat from ashore, use a VPN such as WireGuard or Tailscale rather than opening a port" ([security](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/docs/security.md#L19)). Tailscale's address range counts as local in its checks ([internetAddress.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/src/internetAddress.ts#L25)). A second Signal K server can connect to the first with a token and mirror its data ([mdns-ws.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/packages/streams/src/mdns-ws.ts)). No current proposal for an official cloud service was found in the project's issues or discussions.

## 2. The standard admin UI

- **Retry:** every 5 seconds, with no limit and no button ([WebSocketService.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/packages/server-admin-ui/src/services/WebSocketService.ts#L36)).
- **On a drop:** Dashboard replaces its statistics with a card, "Not connected to the server" ([Dashboard.tsx](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/packages/server-admin-ui/src/views/Dashboard/Dashboard.tsx#L283-L287)). Data Browser keeps its rows, each with its time.
- **On return:** it reads everything again, and it compares `serverStartId`. After a restart it empties its copy of the data, so values the new run doesn't have don't linger ([WebSocketService.ts](https://github.com/SignalK/signalk-server/blob/2942cfaf74b9ba31818fd7437ba291c4008356b7/packages/server-admin-ui/src/services/WebSocketService.ts#L194-L215)).
- **At load with the server down:** the browser's own error, since the server serves the page. It has a web manifest and no service worker.

## 3. Web apps and clients

Chosen from the most downloaded packages, plus two that say most about being offline. Downloads are npm's for the month to 2026-12-26. Freeboard-SK, Instrument Panel and KIP come with the server, so their counts include its installs.

| Package | Version, license, downloads | When the connection drops | Old values | Retry |
| --- | --- | --- | --- | --- |
| [@khaleesi/batdash](https://unpkg.com/@khaleesi/batdash@2.19.0/public/index.html) | 2.19.0, MIT, 4,323 | Says contact is lost and dims the page | Removed by age: 15 s for navigation, wind and engines, 90 s for tanks and batteries | On a close, and after 30 s of silence |
| [@signalk/client](https://github.com/SignalK/signalk-js-client/blob/44402158df24fa6a3dae81db69879db740c09c51/src/lib/connection.js#L140-L157), a library | 2.4.0, Apache-2.0, 26,872 | Tells the app that uses it | Up to the app | At once, then up to 2.5 s apart |
| [Binnacle](https://github.com/NearlCrews/signalk-binnacle/blob/c58009d1767d5272d32bea870101ef868278efd9/src/app/status-notices.ts#L145-L154) | 0.24.3, Apache-2.0, 1,680 | "No link", or "No data" when connected and silent, with a Reconnect button | Tiles marked old [after 10 s](https://github.com/NearlCrews/signalk-binnacle/blob/c58009d1767d5272d32bea870101ef868278efd9/src/features/instruments/tile-catalog.ts#L144) | [Random, up to 30 s](https://github.com/NearlCrews/signalk-binnacle/blob/c58009d1767d5272d32bea870101ef868278efd9/src/shared/signalk/backoff.ts#L1-L4) |
| [Freeboard-SK](https://github.com/SignalK/freeboard-sk/blob/97b0b3709ff4d4945345bf807a3cc78200a4e844/src/app/modules/skstream/skstream.worker.ts#L150-L157) | 3.6.1, Apache-2.0, 32,867 | Red icon ["No server messages!"](https://github.com/SignalK/freeboard-sk/blob/97b0b3709ff4d4945345bf807a3cc78200a4e844/src/app/app.component.html#L658-L667), also after 9 s of silence | The boat fades under a red ["?"](https://github.com/SignalK/freeboard-sk/blob/97b0b3709ff4d4945345bf807a3cc78200a4e844/src/app/modules/map/ol/lib/vessel/layer-vessel.component.ts#L156-L174) after 30 s without a position | [Every 5 s](https://github.com/SignalK/freeboard-sk/blob/97b0b3709ff4d4945345bf807a3cc78200a4e844/src/app/app.component.ts#L2851-L2887) |
| [Instrument Panel](https://github.com/SignalK/instrumentpanel/blob/f11dd7aa5caabe534218d6d3fab71315be9277d7/lib/ui/navbar.js#L305-L314) | 0.26.0, Apache-2.0, 23,168 | "Reconnecting (N) to ws://…" | [The grid is hidden](https://github.com/SignalK/instrumentpanel/blob/f11dd7aa5caabe534218d6d3fab71315be9277d7/lib/ui/main.js#L175-L180) | At once |
| [KIP](https://github.com/SK-Addons/Kip/blob/6bcc24f23b260961dc4daa7ec7450b261f0c5d5a/src/app/app.component.ts#L284-L306) | 4.8.5, MIT, 28,708 | A short message for each try | Kept. Each widget can have [a timeout](https://github.com/SK-Addons/Kip/blob/6bcc24f23b260961dc4daa7ec7450b261f0c5d5a/src/app/widgets/widget-numeric/widget-numeric.component.ts#L50), off to start with | [Every 3 s](https://github.com/SK-Addons/Kip/blob/6bcc24f23b260961dc4daa7ec7450b261f0c5d5a/src/app/core/services/connection-state-machine.service.ts#L360-L377) |
| [Ona Plotter](https://github.com/msallin/ona-plotter/blob/151627fe0d0d7a5fbd722ddaf82c58dcfc4e28e6/OnaPlotter/Components/Layout/MainLayout.razor#L649-L682) | 0.19.0, MIT, 7,805 | "Offline", or "Stale" after 5 s of silence, and a beep | `--` after [10 to 35 s](https://github.com/msallin/ona-plotter/blob/151627fe0d0d7a5fbd722ddaf82c58dcfc4e28e6/OnaPlotter/Models/InstrumentChannel.cs#L102-L130), by kind of value | 1 to 30 s, and [a Retry button](https://github.com/msallin/ona-plotter/blob/151627fe0d0d7a5fbd722ddaf82c58dcfc4e28e6/OnaPlotter/Components/Layout/MainLayout.razor#L62-L72) |
| [Pypilot New UI](https://github.com/Aitonos/signalk-pypilot-newui/blob/9cf157d04eb35c6946929ff2afd62fc0f274cfcb/public/app.js#L1524-L1527) | 3.28.0, AGPL-3.0-or-later, 5,690 | "THIS SCREEN HAS NO LIVE DATA", and what the autopilot is doing meanwhile | Not verified for each readout | Asks over HTTP every 2 s, then opens one connection |
| [Trip Computer](https://github.com/haavardNO/signalk-trip-computer/blob/fb095288eccc24b20920499041ebdb7fcc8b0ced/public/app.js#L587-L620) | 0.7.5, MIT, 5,571 | "Disconnected" | Removed | Every 2 s |

### Things worth keeping

- **Age belongs to the value.** Ona Plotter sets a limit for each kind and gives its reasons in the code: a heading is old after 10 seconds, because a tack takes a few, and a current after 35.
- **Silence is checked, not only a closed connection.** Freeboard-SK, Ona Plotter, Binnacle, Pypilot New UI and batdash each time how long nothing has come.
- **An anchor watch that can't see says so.** Binnacle writes "The server watch cannot alert this display", and [sounds after 30 seconds](https://github.com/NearlCrews/signalk-binnacle/blob/c58009d1767d5272d32bea870101ef868278efd9/src/entities/anchor/anchor.svelte.ts#L42-L60) without contact, because shorter gaps are routine on a boat's network. batdash sounds after 30 seconds too while its anchor watch is on.
- **Controls stop, except the one that makes things safe.** Pypilot New UI disables its controls and leaves only the button that takes the autopilot off, where it was last known to be on.
- **Man overboard can't wait for a server.** Freeboard-SK [keeps it on that display](https://github.com/SignalK/freeboard-sk/blob/97b0b3709ff4d4945345bf807a3cc78200a4e844/src/app/modules/alarms/mob.service.ts#L53-L62) with the position at the press, and doesn't send it later, since the server would place it where the boat is then. Ona Plotter keeps it and [goes on trying](https://github.com/msallin/ona-plotter/blob/151627fe0d0d7a5fbd722ddaf82c58dcfc4e28e6/OnaPlotter/Services/Mob/MobService.cs#L11-L25).
- **"Not confirmed" is its own answer.** Trip Computer says "Command not confirmed. Check trip status." when it can't tell whether a command arrived.
- **A sounding alarm can go either way.** [Mareas](https://github.com/Aitonos/signalk-mareas-ihm/blob/ab9d7277980d2bfd469c035a18144bebc0a93757/public/mobile.html#L7958-L7985) stops its alarms after 15 seconds without data, so that a forgotten tab doesn't ring for something long over. This UI [keeps sounding](../../features/notifications.md#what-it-doesnt-do-yet). Each guards against a different mistake.
- **A browser can hold reconnects back.** A note in Pypilot New UI's [code](https://github.com/Aitonos/signalk-pypilot-newui/blob/9cf157d04eb35c6946929ff2afd62fc0f274cfcb/public/app.js#L8646-L8668) says Firefox delays new WebSockets to a host after failed ones, for up to a minute after the server is back. It asks over plain HTTP until the server answers, then opens one connection.

### Opening with the server down

Of the packages in the table, Ona Plotter and Binnacle register a service worker that keeps the app itself on the device. Browsers allow that only [over HTTPS](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API), and Binnacle's code says it [isn't tried over plain HTTP](https://github.com/NearlCrews/signalk-binnacle/blob/c58009d1767d5272d32bea870101ef868278efd9/src/shared/pwa/register.svelte.ts#L116-L120). For the others, as for this UI, the server that is down is what serves the page.

## 4. Plugins that reach past the boat

The npm registry lists 747 packages as Signal K plugins and 286 as web apps, 779 in all. These are examples of each kind, in alphabetical order, and not a list of all of them. Licenses are as each package gives them.

### A route to the server itself

One package was found that gives a phone a way to the boat's own server.

- **[signalk-tailscale](https://unpkg.com/signalk-tailscale@1.0.3/README.md)** (1.0.3, 2026-08-28, 271 downloads). It joins the boat to its owner's Tailscale network and offers Signal K there under a private name. The phone needs the Tailscale app on the same account. Signal K's own sign-in still applies. It runs Tailscale in a container, through signalk-container, and its setup page is for admins. With Signal K's own HTTPS off, the address it gives is `http://signalk-<boat>.<network>.ts.net`, and the README says to use the name and not the number. Version 1 and later is source available, under [its own license](https://unpkg.com/signalk-tailscale@1.0.3/LICENSE.md). Versions 0.x are Apache-2.0.

No plugin was found for Cloudflare Tunnel, ZeroTier, plain WireGuard or ngrok. People who use those set them up on the boat's computer or router, and Signal K's [FAQ](https://github.com/SignalK/signalk-server/wiki/FAQ:-Frequently-Asked-Questions#how-can-i-get-remote-access-to-signal-k) names four services: ngrok, remote.it, ZeroTier and Tailscale.

### A copy or a relay

These connect out from the boat, so nothing has to be opened on its router. What someone ashore sees is the service's own app or page, or another Signal K server.

| Package | Version, license, downloads | What travels | From ashore |
| --- | --- | --- | --- |
| [@tripsea/signalk-plugin](https://unpkg.com/@tripsea/signalk-plugin@0.1.17/README.md) | 0.1.17, UNLICENSED, 545 | Data to a hosted app, kept while offline | Commands, where the owner allows them |
| [nausto-signalk](https://unpkg.com/nausto-signalk@0.23.4/README.md) | 0.23.4, UNLICENSED, 1,396 | Data to a hosted app, kept for up to 7 days while offline | Switches circuits that Signal K can write |
| [signalk-edge-link](https://unpkg.com/signalk-edge-link@4.5.0/README.md) | 4.5.0, MIT, 1,058 | Live data to a second Signal K server, encrypted, for poor or costly links | Whatever reads that server |
| [signalk-mqtt-bridge](https://unpkg.com/signalk-mqtt-bridge@0.4.0/README.md) | 0.4.0, MIT, 331 | Values to an MQTT broker of the owner's | Values and writes, through the broker |
| [signalk-p2p-plugin](https://unpkg.com/signalk-p2p-plugin@0.12.0/README.md) | 0.12.0, Apache-2.0, 1,328 | Boats' data between Signal K servers, with no account | Other boats' data |
| [signalk-postgsail](https://unpkg.com/signalk-postgsail@0.6.1/README.md) | 0.6.1, Apache-2.0, 739 | Data to a hosted or self-hosted PostgSail, kept while offline | Its dashboards and alerts |
| [signalk-saillogger](https://unpkg.com/signalk-saillogger@6.0.0/README.md) | 6.0.0, Apache-2.0, 763 | Track and readings, and a live view through its relay | Anchor watch, with each command [signed by the phone](https://unpkg.com/signalk-saillogger@6.0.0/lib/relay/commands.js) and valid for 10 minutes at most |
| [signalk-siparu](https://unpkg.com/signalk-siparu@0.2.26/README.md) | 0.2.26, Apache-2.0, 1,410 | Live readings through a relay. History stays aboard | Viewing only |
| [signalk-wattknot](https://unpkg.com/signalk-wattknot@0.3.1/README.md) | 0.3.1, Apache-2.0, 654 | NMEA 2000 messages to a hosted service, or to a hub aboard | Switches, where the owner allows them |

[@meri-imperiumi/signalk-reticulum](https://unpkg.com/@meri-imperiumi/signalk-reticulum@0.11.1/README.md) (0.11.1, EUPL-1.2, 1,371) sends alarms and takes commands over a mesh network that doesn't need the internet.

### Alarms sent ashore

| Package | Version, license, downloads | Where it goes | Without internet |
| --- | --- | --- | --- |
| [@rhizomatics/signalk-teltonika-sms-plugin](https://unpkg.com/@rhizomatics/signalk-teltonika-sms-plugin@0.3.2/README.md) | 0.3.2, Apache-2.0, 279 | SMS through the boat's router | Needs mobile coverage only |
| [signalk-alert-center](https://unpkg.com/signalk-alert-center@0.11.2/README.md) | 0.11.2, MIT, 1,865 | ntfy, PagerDuty, Discord, Telegram and Pushover | Queued across restarts, and sent once it is back |
| [signalk-ntfy](https://unpkg.com/signalk-ntfy@0.2.1/README.md) | 0.2.1, Apache-2.0, 612 | ntfy, hosted or aboard | Works aboard with a server there |
| [signalk-push-notifications](https://unpkg.com/signalk-push-notifications@3.1.0/README.md) | 3.1.0, ISC, 1,704 | WilhelmSK on iPhone, through Apple. Phones aboard are [reached directly](https://github.com/sbender9/signalk-push-notifications/blob/abd3435a1ffe2247de96949d3b8dd72b0cee2a27/src/index.ts#L1224-L1256) instead | Aboard only |
| [signalk-sailorguard](https://unpkg.com/signalk-sailorguard@0.2.0/README.md) | 0.2.0, Apache-2.0, 109 | Its own app | Not checked |
| [signalk-telegram-notifications](https://unpkg.com/signalk-telegram-notifications@1.0.5/README.md) | 1.0.5, MIT, 715 | Telegram | Retried for up to [30 minutes](https://unpkg.com/signalk-telegram-notifications@1.0.5/index.js) |

**Inference:** a copy and a push answer "is my boat all right?" and "wake me". Neither lets our apps show the boat's own Home, data and settings from ashore. Only a route to the server does.

## 5. Native apps for Signal K

| App | How it holds a boat | From ashore | Drop and old values |
| --- | --- | --- | --- |
| [WilhelmSK](https://dglcinc.github.io/signalk-wilhelmsk-docs/user-guide/) (iPhone, iPad, watch) | Several connections, synced between devices. Its [store page](https://apps.apple.com/us/app/wilhelmsk/id1150499484) lists automatic choice by the current IP address | VPN, tunnel or proxy that the owner sets up, or Victron's VRM | Local push retries after 10 s, 60 s, then every 5 minutes, and doesn't replay what was missed. The rest: not verified |
| [SKipper](https://docs.skipperapp.net/home-page/) | Several servers, switched by hand | "switch between your remote IP (via Zerotier, Tailscale, etc..) and local IP" | Not verified |
| [OpenCPN](https://github.com/OpenCPN/OpenCPN/blob/107c4b2837bfc4c02f82d56bc72647d1d9bf981b/model/src/comm_drv_signalk_net.cpp#L105-L141) | One address for each connection | The owner's network | Pings every 30 s, and reconnects when the computer wakes |
| [Boat Instrument](https://github.com/philseeley/boatinstrument/blob/aaa0b5afbceade8391a2a1e273adc5c4cf16960d/lib/boatinstrument_controller.dart#L1164-L1186) | One address, or found on the network | The owner's network | Reconnects after 20 s of silence, and clears every box first |
| [DashYacht](https://github.com/cguegan/DashYacht/blob/90829bc9ac01505d1ff09fd22e135b461060fe1d/App/ContentView.swift#L57-L64) (Mac) | One address | The owner's network | "Retry in N s" with the reason. Values say ["OLD 12S"](https://github.com/cguegan/DashYacht/blob/90829bc9ac01505d1ff09fd22e135b461060fe1d/App/DashboardView.swift#L163-L169) after 5 s |

Our apps hold several addresses for one boat and use one that answers, as [the plan](../../native/PLAN.md#several-servers) describes. The closest model found for that is Home Assistant, below.

## 6. Comparable products

### Home Assistant

The closest match: a server at home, apps that work without the internet there, and a paid relay for elsewhere.

- **One server has an internal address, an external one and the relay's.** The iPhone app uses the internal one when it recognizes the home network, then the relay, then the external one ([ConnectionInfo.swift](https://github.com/home-assistant/iOS/blob/352a7c1feac64d9f956ba9ab8f436b72ddcd2743/Sources/HANetworking/Sources/ConnectionInfo.swift#L255-L283)).
- **It recognizes home by the Wi-Fi's name, and that is costly.** The app asks for precise location, set to Always, because it also needs the name in the background ([ConnectionURLView.swift](https://github.com/home-assistant/iOS/blob/352a7c1feac64d9f956ba9ab8f436b72ddcd2743/Sources/App/Settings/Connection/ConnectionURLView.swift#L320-L332)). The name can read as empty while a phone moves between access points, so the last answer is kept for a while ([ConnectivityWrapper.swift](https://github.com/home-assistant/iOS/blob/352a7c1feac64d9f956ba9ab8f436b72ddcd2743/Sources/Shared/Environment/ConnectivityWrapper.swift#L86-L116)).
- **Plain HTTP away from home is a choice the person makes.** Its [security level](https://companion.home-assistant.io/docs/getting_started/connection-security-level/) either allows it only on the home network or allows it anywhere. When no address is allowed, the screen lists what is missing, such as the location permission ([strings](https://github.com/home-assistant/iOS/blob/352a7c1feac64d9f956ba9ab8f436b72ddcd2743/Sources/App/Resources/en.lproj/Localizable.strings#L649-L658)).
- **The web page says so within a second,** as "Connection lost. Reconnecting…" ([mixin](https://github.com/home-assistant/frontend/blob/07db2601dae6326f78197985e54e0c1cfef5a40d/src/state/disconnect-toast-mixin.ts#L110-L122)). It asks the server for an answer every 30 seconds and reconnects without one ([mixin](https://github.com/home-assistant/frontend/blob/07db2601dae6326f78197985e54e0c1cfef5a40d/src/state/connection-mixin.ts#L475-L494)). Retries grow to 5 seconds apart and never stop ([connection.ts](https://github.com/home-assistant/home-assistant-js-websocket/blob/8c16f2590c54a6db215d517070a2a67ca387cb58/lib/connection.ts#L554-L597)).
- **Opening without it** gives "Unable to connect to Home Assistant", a countdown from 60 seconds and "Retry now" ([ha-init-page.ts](https://github.com/home-assistant/frontend/blob/07db2601dae6326f78197985e54e0c1cfef5a40d/src/layouts/ha-init-page.ts#L15-L96)).
- **The relay passes on encrypted traffic by the name asked for.** The home connects out, and encryption runs from the phone to the home ([SniTun](https://github.com/NabuCasa/snitun/blob/2b4f2bc5d58a4fd88c4e9e1e057fb0e8c2458191/README.md)). It is a [subscription](https://www.nabucasa.com/link/), $6.50 a month.

### Others

- **Victron VRM.** The boat's device makes only outbound connections, "No port forwarding or other internet router configuration is necessary" ([Cerbo GX manual](https://www.victronenergy.com/media/pg/Cerbo_GX/en/troubleshooting.html)). The portal has a [no data alarm](https://www.victronenergy.com/live/vrm_portal:alarms) for an installation that went quiet, which only something ashore can raise.
- **Garmin OnDeck.** Its [Offline Alarm](https://www8.garmin.com/manuals/webhelp/GUID-1A1F58AA-95F0-4800-804B-4976606478EE/EN-US/OnDeck_System_OM_EN-US.pdf) goes out when the boat hasn't reported for more than 70 minutes.
- **Plex.** Direct first, and [a relay when that fails](https://support.plex.tv/articles/216766168-accessing-a-server-through-relay/), at a lower speed. The person sees one server either way.
- **Tailscale.** Private to the people let in. A machine can be [shared](https://tailscale.com/docs/features/sharing) with someone who has their own account. The free plan covers [6 users](https://tailscale.com/pricing). A phone runs [one VPN at a time](https://tailscale.com/docs/reference/faq/other-vpns). A device's sign-in [ends after 180 days](https://tailscale.com/docs/features/access-control/key-expiry) unless that is turned off, which matters for a boat nobody is on. [Funnel](https://tailscale.com/docs/features/tailscale-funnel) makes a service public, which is a different thing from the private network. The client can be [built into an app](https://github.com/tailscale/libtailscale/blob/6e39932dde8ba75d13a79281cb0792d78e74e79f/README.md#L3-L6), with a [Swift package](https://github.com/tailscale/libtailscale/blob/6e39932dde8ba75d13a79281cb0792d78e74e79f/swift/README.md#L61-L77).
- **Cloudflare Tunnel.** Connects out from the boat to a public name. The [quick kind](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) needs no account and is "for testing and development". The [terms](https://www.cloudflare.com/terms/) restrict selling access and providing "a virtual private network or other similar proxy services", so a product built on it needs their answer first.

## 7. What this UI does today

Read in this repository at `d5750c4b`. The rows on a drop while in use and on writes, for the iPhone and Android, are from version 0.3.1.

| Situation | Web | iPhone and iPad | Android |
| --- | --- | --- | --- |
| **Noticing a dead connection** | When the browser reports it closed ([connection.ts](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/src/server/connection.ts#L347-L356)) | A ping every 10 s, with 5 s to answer ([Session.swift](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/Core/Sources/SignalKServer/Session.swift#L411-L423)) | A ping every 10 s ([Trust.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/server/src/main/kotlin/io/openwaters/signalk/server/Trust.kt#L77-L78)) |
| **Retry** | 2 s after each failure, for good | The same, and at once on another network ([Servers.swift](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/SignalK/Servers.swift#L97-L101)) | The same ([SignalKApp.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/app/src/main/kotlin/io/openwaters/signalk/SignalKApp.kt#L68-L92)) |
| **Drop while in use** | After 3 s, a bar: "Can't reach Signal K. Trying again…" ([Shell.tsx](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/src/app/Shell.tsx#L396-L411)) | The same words above the tab bar, except over an open web app ([MainView.swift](https://github.com/openwatersio/signalk-ui/blob/v0.3.1/ios/SignalK/MainView.swift#L105-L118)) | The same words at the top, except over an open web app ([Notices.kt](https://github.com/openwatersio/signalk-ui/blob/v0.3.1/android/app/src/main/kotlin/io/openwaters/signalk/Notices.kt#L64-L98)) |
| **Values on Home after a drop** | Stay as they were. They fade only when the server says a value timed out ([slots.ts](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/src/widgets/slots.ts#L255)) | The same ([WidgetView.swift](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/SignalK/WidgetView.swift#L61-L62)) | The same ([WidgetTile.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/app/src/main/kotlin/io/openwaters/signalk/pages/WidgetTile.kt#L90)) |
| **A value's own page** | The number stays. How long ago each source was heard keeps counting | The same. An alarm's page leaves an old number out ([AlarmPage.swift](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/SignalK/AlarmPage.swift#L78)) | The same ([AlarmPage.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/app/src/main/kotlin/io/openwaters/signalk/pages/AlarmPage.kt#L161)) |
| **Opening out of reach** | The browser's error. If the page did load, "Can't reach Signal K", with Try again ([App.tsx](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/src/app/App.tsx#L198-L207)) | "Can't reach *boat*. Check that this device is on the boat's network." ([MainView.swift](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/SignalK/MainView.swift#L186-L199)) | A spinner on Home and Data, under the bar ([HomePage.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/app/src/main/kotlin/io/openwaters/signalk/pages/HomePage.kt#L102), [DataPage.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/app/src/main/kotlin/io/openwaters/signalk/pages/DataPage.kt#L54-L64)) |
| **Kept from last time** | Nothing | The list of boats, and none of their data ([SavedServer.swift](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/Core/Sources/SignalKServer/SavedServer.swift#L11-L31)) | The same ([SavedServer.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/server/src/main/kotlin/io/openwaters/signalk/server/SavedServer.kt#L14-L36)) |
| **Signal K restarts** | Like any drop, then everything is read again, so values the server lost go ([connection.ts](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/src/server/connection.ts#L325-L368)). One asked for here is followed until it is back | The same. After 90 s it says that it is taking long ([Session.swift](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/Core/Sources/SignalKServer/Session.swift#L23-L35)) | The same |
| **Another boat answers** | Not checked. A page left open goes on with whichever boat answers at its address ([connection.ts](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/src/server/connection.ts#L407-L413)) | "This isn't *boat*", and the sign-in isn't sent | The same ([WhileClosed.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/app/src/main/kotlin/io/openwaters/signalk/pages/WhileClosed.kt#L33-L47)) |
| **Local network not allowed** | Doesn't arise | Looks like any boat out of reach ([Session.swift](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/Core/Sources/SignalKServer/Session.swift#L288-L290)). Only Add a boat says why | The same ([AddServerPage.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/app/src/main/kotlin/io/openwaters/signalk/pages/AddServerPage.kt#L321-L353)) |
| **Writes** | A switch still tries, then says "Couldn't change it" ([Control.tsx](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/src/widgets/Control.tsx#L77-L103)) | A switch can still be touched. Once the drop is known nothing is sent, and it says "Couldn't change it" ([Session.swift](https://github.com/openwatersio/signalk-ui/blob/v0.3.1/ios/Core/Sources/SignalKServer/Session.swift#L761-L764)). Answering an alarm fails at once, with the reason | The same ([Session.kt](https://github.com/openwatersio/signalk-ui/blob/v0.3.1/android/server/src/main/kotlin/io/openwaters/signalk/server/Session.kt#L746)) |
| **Alarms already listed** | Stay, with nothing to say they are from before. An empty list says "Waiting for Signal K" ([NotificationsPage.tsx](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/src/pages/NotificationsPage.tsx#L59-L64)) | Stay. An empty list says the boat can't be reached | Stay. An empty list says "Waiting for Signal K" |
| **An alarm that was sounding** | Goes on and gets no louder ([sounder.ts](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/src/notifications/sounder.ts#L236-L252)) | Its notification stays up | Goes on |
| **Alarms that can't arrive** | Nothing says so | The Alerts page says a locked iPhone hears nothing after about half a minute. Nothing says so on a drop | With Alerts on, "Lost *boat*. Alarms can't reach this phone until it's connected again." sounds as an alarm after a minute ([AlertService.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/app/src/main/kotlin/io/openwaters/signalk/alerts/AlertService.kt#L182-L194)) |

### Where the three differ

- **Speed.** The phone apps know within about 15 to 20 seconds. The web UI has no limit of its own.
- **Opening without the boat** gives three different first screens.
- **Losing the boat is an alert on Android only.** [The plan](../../native/PLAN.md#saying-what-will-work) asks for it "while still on the boat's Wi-Fi". Android doesn't look at the network, so it also sounds for someone who went ashore.
- **Choosing between addresses.** The iPhone app gives a better address 0.7 seconds more once another has answered ([Reach.swift](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/Core/Sources/SignalKServer/Reach.swift#L63-L78)). Android asks all at once and then waits for each in turn, up to 5 seconds, before it takes a later one ([Reach.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/server/src/main/kotlin/io/openwaters/signalk/server/Reach.kt#L41-L65)). Someone who has just left the boat waits for that.
- **Networks.** Android ties the whole app to Wi-Fi when there is any, unless a VPN is on ([Networks.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/app/src/main/kotlin/io/openwaters/signalk/Networks.kt#L3-L18)). That is right for a boat's Wi-Fi without internet. A route over the internet would need mobile data at that moment.
- **Names.** The bar says "Signal K" and the iPhone's page says the boat's name.

### What stands in the way of a VPN today

Both apps refuse `http://` for a name outside the local network, and a Tailscale name counts as one ([Address.swift](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/Core/Sources/SignalKCore/Address.swift#L19-L26), [Address.kt](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/android/core/src/main/kotlin/io/openwaters/signalk/core/Address.kt#L25-L29)). They accept Tailscale's numbers. Where a boat's Tailscale address is an `http://` name, as in [section 4](#a-route-to-the-server-itself), it can be opened in a browser and not added to our apps. On an iPhone the app's [own settings](https://github.com/openwatersio/signalk-ui/blob/d5750c4bc9343f5bbdee381ba6fb0082285aaa67/ios/Info.plist#L7-L44) would have to allow it as well.

## 8. Telling the reasons apart

The rest of this note is **a proposal, and inference throughout** unless it links to something.

A client can't always know why. It should say what it knows, and say "may" where it doesn't.

| What can be seen | What it means | Web | iPhone | Android |
| --- | --- | --- | --- | --- |
| The device has no network | Nothing can be reached | A hint from the browser | Yes | Yes |
| Mobile data only, and no route over the internet | Away, or the boat's Wi-Fi isn't joined | No | Yes | Yes |
| Local network not allowed | The app is held back, not the boat | No | From Bonjour, or from a `NWConnection` ([Apple](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy)) | From the permission on Android 17. A blocked connection [only times out](https://developer.android.com/privacy-and-security/local-network-permission) |
| The address refuses the connection | Something is there, and Signal K isn't running | No | Yes, not kept today | Yes, not kept today |
| No answer at all | Away, or the boat's computer is off | Yes | Yes | Yes |
| Status 503, or a proxy's error | Signal K is stopping, or down behind a proxy | Yes | Yes | Yes |
| This boat is announced on the network | Aboard. If no saved address answers, it moved or it is down | No | Yes | Yes |
| Another boat is announced | On someone else's network | No | Yes | Yes |
| The router's address isn't the one from last time | Probably another network. The same address proves nothing, since most routers share a few | No | [Yes](https://developer.apple.com/documentation/network/nwpath/gateways) | Yes |
| The Wi-Fi's name | Aboard or not, whenever the phone is on Wi-Fi | No | Needs [an entitlement and, for this use, precise location](https://developer.apple.com/documentation/networkextension/nehotspotnetwork/fetchcurrent(completionhandler:)) | Needs [location too](https://developer.android.com/reference/android/net/wifi/WifiInfo) |

**The Wi-Fi's name can wait.** The other signals settle most cases without a location prompt, and Home Assistant shows what the name costs. There may also be a cheaper way later: the [alerts aboard](../../native/PLAN.md#two-routes) planned for the iPhone have the person choose the boat's Wi-Fi, and iOS then [matches the name itself](https://developer.apple.com/documentation/networkextension/neapppushmanager/matchssids) and says [whether that setup is in use](https://developer.apple.com/documentation/networkextension/neapppushmanager/isactive).

### Reasons, words and what to do next

The first that fits is the one to show. The words are drafts.

| Reason | Shown when | Says | Offers |
| --- | --- | --- | --- |
| **Not allowed** | The permission is off | Signal K isn't allowed to use your network | Open Settings |
| **Restarting** | Someone asked for it here, or status 503 | Signal K is restarting | Nothing. It comes back by itself |
| **Another boat's network** | Only other boats are announced | You're on Wren's network | Set up Wren, which can mean requesting access |
| **Not answering** | This boat's computer is there and Signal K isn't | You're aboard Aurora, but Signal K isn't answering. Check that it's running | Try again |
| **Moved** | This boat is announced at an address that isn't saved | Aurora has a new address | Use it, signing in again |
| **Away** | No network, mobile data only, or another router | You're away from Aurora | Reach it from anywhere, if that isn't set up. Otherwise, that its remote route doesn't answer either |
| **Not found** | None of these | Can't find Aurora on this network. You may be away from it, or its computer may be off | Try again, and look for boats |

- This covers the four situations in [issue 203](https://github.com/openwatersio/signalk-ui/issues/203). Its fourth, aboard another boat without its Wi-Fi, looks the same as Away, so Away also says to join the boat's Wi-Fi.
- **Looking for boats runs only while this screen is up,** after the 3 seconds, and only where the permission was already given. That answers the issue's second question: another boat is offered here and not while your own is connected.
- **A name on the network is only a claim.** Anyone can announce one. Showing it sends nothing, and the boat is checked before any sign-in, as today.

## 9. One set of states and rules

### The states

| State | Means | Data | Writes | Alarms |
| --- | --- | --- | --- | --- |
| **Connecting** | First try since opening, up to 3 s | From last time, marked old | Off | Unknown |
| **Live** | Connected, and heard from within the last 10 s | Live | On | Heard |
| **Out of reach** | Not connected, with one of the reasons above | Old, with an age | Off | Not heard, and it says so |
| **Needs you** | It answers, and wants a sign-in, a certificate or a look at which boat it is | Hidden | Off | Not heard, and it says so |
| **Without live data** | Signal K answers and its live connection is off | Read once, with its time | On for settings, off for switches | Not heard, and it says so |

**Route** is a separate fact: directly, over a private network, or through a cloud service. It never changes the state. It is shown in the boat's details, and where it matters, such as a slow connection.

### Rules that hold everywhere

1. **Nothing old looks live.** Whatever isn't live is faded and has an age, in words such as "12 min ago". Color can't be the only sign.
2. **Age belongs to each value.** After a reconnect a value stays old until it has been heard again, since the server's snapshot can hold one from hours ago. All three clients already tell the two apart when they work out when a value was heard.
3. **An alarm color is never shown for an old value,** and neither is the lack of one. A depth from 10 minutes ago isn't "normal".
4. **Lost alarms are stated,** in the bar and on Notifications: "Alarms from Aurora can't reach this iPad." "Nothing needs your attention" is only said while live.
5. **No write waits in a queue.** A pump that starts an hour after someone pressed the button is worse than one that didn't start.
6. **Every message names the boat and gives one next step.**
7. **It never stops trying while someone is looking,** and always offers Try again.

### When it drops while in use

| | What happens |
| --- | --- |
| **Finding out** | After 5 s with nothing heard while following data, ask the server for an answer. After 5 s more without one, it is lost. The web asks a question on the live connection, and the apps ping |
| **As soon as it is known** | Switches and alarm answers stop taking touches. A write that was on its way says "Not confirmed", and the value is read again on return |
| **3 s after it is lost** | The bar appears, with the boat's name and that alarms can't be heard. Values fade and show their age |
| **After a value's own limit** | Numbers that people steer by become "—": depth, wind, heading, speed and other vessels. Slow ones stay with their age: tanks, batteries, temperatures and the boat's position. The limit is the path's `timeout` where Signal K has one, and a minute otherwise. Signal K is discussing a limit that comes [with the value itself](https://github.com/SignalK/signalk-server/issues/3456), from whoever sends it |
| **1 min** | If the device was meant to hear alarms, losing the boat is an alert of its own. See below |
| **What stays** | The page, the place on it, anything typed, and the list of alarms under "As of 14:32". Save is off and says why |
| **On return** | Check that it is the same boat, sign in, read everything again, then remove the bar. Each value goes live as it is heard. A new `serverStartId` means Signal K restarted, so answers to alarms and requests for access were forgotten |

- **A web app inside ours has its own connection** and shows its own state. The bar stays above it, also in the phone apps, where an open web app hides it today.
- **Retry:** at once, then after 2 seconds with a little randomness, as [the WebSocket standard](https://www.rfc-editor.org/rfc/rfc6455#section-7.2.3) advises, growing to 15 seconds. A change of network, coming back to the app or a touch starts it over. On the web, ask over plain HTTP first and open the live connection once that answers, so a browser that holds back failed WebSockets doesn't delay the return.

### Alarms

- **One that is sounding goes on, and gets no louder,** as today. It gains one button that works without the boat, **Stop on this device**, which says that nobody else is told. Silence and Acknowledge are off, since both mean everyone.
- **Losing the boat sounds only when it probably matters:** while an anchor watch is on, or while the device is still on the same network. When someone has left, a quiet notification says that alarms no longer reach them, once. This changes Android, which sounds either way today, and brings the iPhone and the web in line as far as each can: a page can say it while open, and the iPhone app only while it is running.
- **A quiet Wi-Fi router looks like going ashore.** That is why an anchor watch counts whatever the network says.
- **Only something ashore can report a boat that went dark.** Nobody aboard is left to say it. That belongs to the relay in [the plan](../../native/PLAN.md#saying-what-will-work), as Victron's and Garmin's alarms show.

### Opening when the boat can't be reached

**The apps:**

- Open on the boat that was open last, at Home, in its usual arrangement, with what was last heard and when. For someone at home that answers a real question: where the boat is, and how its batteries were at 14:32.
- Above it, the reason and its next step. The screen isn't blocked, so switching boats, Settings and Add a boat work.
- This needs a small copy on the device: the arrangement, each shown value and its time. It belongs to the sign-in, so it goes when someone signs out or removes the boat. The [privacy policy](../../../PRIVACY.md) lists what the apps keep, so it changes too.
- With nothing kept yet, the reason has the screen to itself. That replaces the Android spinner.

**The web is a different problem.** The server that is down is the one that serves the page.

- **Over plain HTTP, nothing of ours can run.** The browser shows its own error, and no code of ours can change that. The honest answers are the native app, and a page that is already open.
- **So a page that is open has to last.** It never reloads itself while Signal K is away, and its error page's Reload button should check that the server answers before it throws the page away.
- **A page that did load and can't sign in** should tell its three causes apart: no answer, a proxy's page in place of an answer, and Signal K without live data. All three say "Can't reach Signal K" today.
- **Over HTTPS, a service worker could keep the UI itself** and show the last known boat, as Ona Plotter and Binnacle do. Most boats' servers are reached over plain HTTP, so this pays off mainly with a remote route.
- **A remote route can answer for the boat.** Whatever stands ashore is up when the boat isn't, so it can say "Aurora was last heard from at 14:32" where the browser would show an error.

## 10. Reaching the boat from ashore

| | Private network (VPN) | Tunnel to a public name | Relay that can't read | Cloud copy |
| --- | --- | --- | --- | --- |
| **Examples** | Tailscale, ZeroTier, WireGuard | Cloudflare Tunnel, ngrok, Tailscale Funnel | Home Assistant's relay, Plex's | Victron VRM, the services in [section 4](#a-copy-or-a-relay) |
| **Who can reach the server** | People and devices let in | Anyone who finds the name, up to Signal K's sign-in, unless something in front asks first | Whoever the service lets in, up to Signal K's sign-in | Nobody. They reach the copy |
| **Who can read the traffic** | Only the two ends | The tunnel's operator, where encryption ends with it | Only the two ends | The service |
| **Setup** | An account, software on the boat, and an app on each phone | A name and software on the boat. Nothing on the phone | Software on the boat, and signing in once | Software on the boat, and signing in once |
| **Crew** | Each needs an account or a shared machine | A link, and their own Signal K sign-in | An invitation | An invitation |
| **Cost to run** | None for us. The owner's plan | None for us. The owner's plan | Servers and all the traffic | Servers and storage |
| **Aboard without internet** | The local address goes on working | The same | The same | The boat works. The copy is old |
| **What our apps show** | Everything | Everything | Everything | Only what was copied |
| **When the boat is off** | Nothing answers | An error from the operator | It can say when the boat was last there | The last data, with its time |

### Near term: work with a VPN the owner already has

Whatever sets it up, a VPN needs no service of ours, and it is what Signal K recommends. Three changes make it work well, and none of them depends on which VPN it is:

1. **Accept its address.** Decide how to treat `http://` names that exist only inside a private network. The traffic is encrypted by the VPN, but with the VPN off, another device on the same Wi-Fi could answer for the name. HTTPS avoids the question.
2. **Offer it while aboard.** "Reach Aurora from anywhere" belongs on the boat's page, where the app can check the second address against the boat it is connected to, and sign in there at once. From home it is too late, as [issue 202](https://github.com/openwatersio/signalk-ui/issues/202) says.
3. **Try every address without waiting.** Android should take one that answers as the iPhone app does.

Building the VPN into the app would spare people a second app. The parts exist for Tailscale. Whether it leaves the phone's one VPN free, survives in the background and carries web apps is untested.

### Long term: a cloud service as one more route

A boat already has a list of addresses, and the app uses whichever answers with the right boat. A cloud service fits as another entry in that list, if five things hold:

- **The boat connects out.** Nothing is opened on its router.
- **The service can't read what passes.** Encryption runs from the phone to the boat, as in Home Assistant's relay. Then a sign-in to Signal K stays between the two.
- **The boat proves who it is.** Today a boat only states its ID, which it announces to everyone nearby, so each address needs its own sign-in. A key made aboard and remembered by the phone would let every route that proves it share one sign-in.
- **Local always wins.** The app looks for the boat nearby first and moves to it when it appears. Aboard, with the internet down, nothing changes.
- **It is optional.** Without it everything here still works.

It adds what a VPN can't: saying when a boat was last heard from, raising an alarm when one goes dark, and carrying the alerts [planned for the relay](../../native/PLAN.md#two-routes). Whether those are one service or two is open.

**What the client needs now** is to stop thinking of addresses and think of routes, each with a kind, an address, how the boat proves itself there, its own sign-in, and which network to use. Android needs the last one most.

## 11. Proposed phases

| Phase | Delivers | Needs |
| --- | --- | --- |
| **1. Tell the truth** | Old values faded with an age, switches off, "alarms can't reach this device", and the web noticing silence. The states and times as shared cases in `test/contract`, as [the ladder](../../../test/contract/ladder.json) is | Nothing new |
| **2. Say why** | The reasons in section 8, in both apps, and the web's three. Offering another boat. A quieter Android when someone goes ashore | [Issue 203](https://github.com/openwatersio/signalk-ui/issues/203) |
| **3. Reach it over a VPN** | Private names accepted, "Reach it from anywhere" set up while aboard, and routes in place of addresses | [Issue 202](https://github.com/openwatersio/signalk-ui/issues/202) |
| **4. Open with what was last heard** | The copy on the device, and the privacy policy | A decision on what is kept |
| **5. A cloud route** | The relay as a route, "last heard from", and a boat gone dark | The relay in stage 6 of [the plan](../../native/PLAN.md#stages) |

Phase 1 comes first because an old depth that looks live is the one problem here that can put a boat aground.

## 12. Open decisions

1. **When a number goes.** Should depth, wind, heading and speed become "—" after a limit, as proposed, or stay faded with their age? Other apps do both.
2. **The Wi-Fi's name.** Use it, with an entitlement and a prompt for precise location, or go without, as proposed?
3. **Losing the boat.** Should it sound only during an anchor watch or on the same network, as proposed, or always, as Android does now?
4. **An alarm that was sounding.** Go on until someone stops it on the device, as proposed, or stop by itself after a while?
5. **What an app keeps on the device.** The values on Home and their times, as proposed, all of the data, or nothing? The position is the sensitive one.
6. **Plain HTTP inside a VPN.** Allow private names, only while a VPN is on, or ask for HTTPS?
7. **The first remote route.** Work with the VPN people bring, as proposed, or build one into the apps from the start?
8. **What the cloud service is.** A relay that can't read, as proposed, or a copy, or both? And is it the same service as the relay for alerts?
9. **Turning on the server's own check for old values.** Suggest it to admins now, or wait until Signal K turns it on?

### Already on the board

The [project board](https://github.com/orgs/openwatersio/projects/7) has these as known gaps. They were checked against `d5750c4b` by reading the code and docs, except where the table says otherwise.

| On the board | Today | Covered by |
| --- | --- | --- |
| The switch widget still writes while the live connection is down | Still so, on the web. In the phone apps a switch can be touched, and nothing is sent | Phase 1: switches are off unless live |
| With Signal K out of reach, neither silencing nor acknowledging works | Still so, and can't work, since both are for everyone | Phase 1: Stop on this device |
| If Signal K goes away during an alarm, the device keeps sounding | Still so, on purpose | Phase 1, decision 4 |
| While live data is off, "Can't reach Signal K" stays up even though settings and plugins work | Still so | A state of its own |
| A proxy's page in place of the sign-in check shows "Can't reach Signal K" | Still so | Phase 2: the web's three causes |
| A reading the server dropped stays in Data until Data is read again | Still so while connected | In part: its age shows |
| A reading the boat stopped sending keeps its place in a widget | Not checked | In part: a value past its limit can give up its place |
| If data can't be read again after returning to Data, old values stay and Pause stays off without saying why | Still so | Phase 1: they are marked old, which is why Pause is off |
| While an access request waits, Notifications doesn't also say the boat can't be reached | Still so on the page. The bar says it | Phase 1: Notifications says so whenever alarms can't be heard |
| A screen that needs sign-in shows no alarms once signed out, and doesn't say so | Still so | Phase 1: the Needs you state says so |
| iOS drops the connection about half a minute after the app leaves the screen | Still so | Not solved here. Alerts aboard in the plan |
| Alarms someone closed come back when the app restarts or reconnects | After a restart of the app, still so. After a reconnect they stay closed unless their time changed | Not covered |
| After a dropped connection or a clock change, an alarm can get louder late or early | Narrower now. The [spec](../../specs/notifications.md#limits) lists the cases left | Not covered |
| An unreachable demo keeps saying so in the list until opened again | On the iPhone only | Not covered |
| "Signal K is back" still pops up after a restart | The words are gone from the web UI and both apps | Can be closed |
| Two addresses for one boat keep separate sound settings, so it can sound twice | Still so, on the web | Not covered. A remote address on the web makes it more common |
| Alerts away from the boat, and Notifications while the web UI is closed | Not built | Phase 5 |
| Fold the community's discussion of held writes into our proposal | Open | Fits rule 5: a lost connection can't send the release, so [the equipment has to stop by itself](../../specs/widgets.md#what-a-button-does) |

### Not on the board yet

1. The web notices a silent connection, by asking over the live connection.
2. Values on Home and in Data fade and show their age when the boat is lost, on all three.
3. Say that alarms can't be heard, on all three.
4. Android opens on a page that says the boat can't be reached, and not a spinner.
5. Android sounds for a lost boat only during an anchor watch or on the same network, and the iPhone app gains the same alert while it runs.
6. The apps keep why a connection failed: refused, no answer, or not allowed.
7. Android takes the first address that answers, as the iPhone app does.
8. Use `serverStartId` to tell a restart, which forgets answers to alarms, from a dropped connection.
9. Retries spread out, and the web asks over HTTP first.
10. The connection states and times become shared contract cases.
11. The apps keep the last values on the device.
12. An open web page checks that the same boat answers when it reconnects.

## 13. Not verified

- **Nothing was run.** Times are from reading code. How long a browser takes to report a dead connection on a boat's Wi-Fi, on each platform, is the first thing to measure.
- **That Firefox holds back WebSockets** for up to a minute after failures is from a note in another app's code, and wasn't tried.
- **Whether a refused connection is told from no answer** as cleanly as section 8 hopes, on both phone systems and through a boat's router.
- **Whether the router's address is a useful hint,** and how often home and boat share one.
- **Whether iOS's Local Push setup tells the app it is on the boat's Wi-Fi without the location permission.** The documentation suggests it. The entitlement hasn't been granted.
- **WilhelmSK, SKipper and other apps without public source:** what they show on a drop or when opened out of reach.
- **Hosted services:** what they keep, whether they are up, and what they cost. Only the plugins' code and documentation were read.
- **Tailscale built into an app:** whether it leaves the phone's VPN free, keeps working in the background, and carries a web view.
- **Tailscale without internet after a restart aboard.** [Its cache](https://tailscale.com/docs/reference/client-side-netmap-caching) of the network "does not guarantee" that devices can talk.
- **"Not found" means not found by searching text.** An app can do something in words or a language the search missed.

## 14. How this was searched

On 2026-12-27:

- **Packages:** every result of npm's search for the keywords `signalk-node-server-plugin` (747) and `signalk-webapp` (286), 779 packages without repeats. Packages with neither keyword would be missed, apart from a few found with plain text searches.
- **Remote access, relays and alerts:** names, descriptions, keywords and READMEs were searched for terms such as VPN, tunnel, Tailscale, Cloudflare, ZeroTier, WireGuard, ngrok, proxy, remote, cloud, relay, push, MQTT, SMS and sync. The source of about 75 packages was then read in part.
- **Web apps:** the most downloaded for npm's last month (2026-11-27 to 2026-12-26), and Binnacle.
- **Native apps:** GitHub, the App Store and Google Play, with a few search terms each. This isn't a complete list.
- **Package files were unpacked and read, never installed or run.**
