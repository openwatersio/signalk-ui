# Signal K for iOS

The iPhone and iPad app, in SwiftUI. The [plan](../docs/native/PLAN.md) says what gets built and when, and the [design system](../docs/native/design-system.md) says how the web UI's design becomes native.

- `SignalK/` is the app. Files added to it join the build on their own.
- `Core/` is a Swift package with the rules the web UI and both apps share, and no interface.
- `contract/` and `upstream.lock.json` are the shared tokens and cases from the web commit this app matches. `node scripts/native.mjs pin ios <commit>` changes them; don't edit them by hand. After moving the pin, merge with a merge commit: a squash or rebase replaces the commit it names.
- `parity.md` says how each page compares with the web UI.

You need Xcode 26 or later. Open `SignalK.xcodeproj` and run it, or from this folder:

```bash
xcodebuild -project SignalK.xcodeproj -scheme SignalK -destination 'generic/platform=iOS Simulator' build
```

The core's tests need only Swift, and also run on Linux:

```bash
swift test --package-path Core
```
