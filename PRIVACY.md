# Privacy policy

Effective January 1, 2027

This policy covers the Signal K apps for iPhone, iPad and Android that are built from this repository. They are made by Open Water Software, LLC, doing business as Open Waters ("Open Waters", "we" or "us").

## The short version

- The apps talk to the Signal K servers in your list. We don't receive what they send or show.
- You don't need an account with us, and the apps have no ads.
- The apps don't send us crash reports or usage data.
- We don't sell personal information or track you.

## Signal K servers

The apps connect to the servers in your list, on your boat's network or over the internet. Those are the servers you add and, if it's in your list, a demo boat at `demo.signalk.org`, which the Signal K project runs. You can remove any of them. The apps ask each server for its data, alarms and apps, and send it what you do, such as signing in. If you sign in with a username and password, the app sends them to that server and doesn't keep the password.

Whoever runs a server can see your requests to it, and decides what it keeps. That includes the demo boat, which sees your IP address like any website does. When a server's address starts with `http://`, the connection isn't encrypted, and others on the network may be able to read it.

## Plugins

A server's admin can see plugins in the apps, with their icons. Most icons come from the server itself.

On an iPhone or iPad, when the server doesn't have a plugin's icon, the app gets it from the web address the server gives for it. That is usually a public site that holds the files of published plugins, such as `unpkg.com`. The site can see your IP address and which icon was asked for, which can show what is installed on your boat or which plugins you looked at. The app sends it no cookies and nothing about your sign-in. On Android the app itself gets icons only from your server.

On both, some pages about plugins are your server's own web pages, shown inside the app. They can load icons, screenshots and other pictures from sites like that one.

When you open the list of a plugin's versions, your device asks npm, the service most plugins are published on, at `registry.npmjs.org`. npm can see your IP address and which plugin you looked at. The request has nothing about your sign-in.

When your server's own web page makes one of these requests, the other site can also see the address the app uses for your server.

## Apps from your server

The apps can open web apps that are installed on your server, such as charts. Other people make most of them. They can store information on your device and contact services of their own, such as a map provider, under those services' privacy policies.

On an iPhone or iPad, a web app can ask for your location. It gets it only if you allow it, and you can change that in Settings. We don't receive your location.

A web app can also ask you for a file. It gets only the files you choose, and the pictures and videos you take for it. On an iPhone or iPad you allow the camera and microphone first. On Android your camera app takes them. They go to the web app, not to us.

A web app can give you a file too, and you choose where it goes. On an iPhone or iPad, saving a picture to Photos asks for permission to add to them, and doesn't let the app see the ones you have. The app deletes its own copy once you have chosen or signed out, and otherwise when it next opens after you closed it. We don't receive it.

## Information on your device

The apps keep your list of servers, your sign-in to each one, your settings, and what web apps store. The sign-ins are in the iPhone and iPad keychain, or encrypted on Android, and aren't included in backups. Removing a server from the app removes its sign-in and what its web apps stored.

The apps look for Signal K servers on the network you are on. What they find stays on your device.

## Notifications

If you turn on alerts, the app shows alarms from your servers as notifications. Your device makes them itself, from what the server sent, and they don't pass through us. Depending on your settings, they can be read on a locked screen.

## Test versions and app stores

Apple runs TestFlight and the App Store, and Google runs Google Play, under their own privacy policies. They may share information with us about installs and crashes, depending on your device's settings. If you send feedback through them, we receive what you send, which can include your email address, screenshots and details about your device. We use it to fix and improve the apps.

## Children

The apps aren't directed to children under 13, and we don't knowingly collect personal information from children.

## Changes to this policy

We post changes here and update the date above. If a change affects how your information is handled in an important way, we say so in the app or its release notes before it takes effect.

## Contact

Questions and privacy requests: [privacy@openwaters.io](mailto:privacy@openwaters.io)
