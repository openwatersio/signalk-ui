# Signal K for Android

The phone and tablet app, in Jetpack Compose and Material 3. The [plan](../docs/native/PLAN.md) says what gets built and when, and the [design system](../docs/native/design-system.md) says how the web UI's design becomes native.

- `app/` is the app.
- `server/` is a Kotlin module that finds, trusts, signs in to and listens to servers, with no Android in it.
- `core/` is a Kotlin module with the rules the web UI and both apps share, and no Android in it.
- `contract/` and `upstream.lock.json` are the shared tokens and cases from the web commit this app matches. `node scripts/native.mjs pin android <commit>` changes them; don't edit them by hand. The core tests also read `test/contract/saved` at the root, which has no copy here. After moving the pin, merge with a merge commit: a squash or rebase replaces the commit it names.
- `parity.md` says how each page compares with the web UI.

You need Java 21 and an Android SDK, with `ANDROID_HOME` set. From this folder:

```bash
./gradlew :app:installDebug
```

Try it against a Signal K server on your network, or on this computer at `10.0.2.2` from an emulator. Give the phone a second server to see how it keeps boats apart.

To try alerts, turn on Settings › Alerts, touch Send a test, and lock the phone. `adb shell dumpsys deviceidle force-idle` puts it to sleep the way a night on the table does, and `adb shell dumpsys deviceidle unforce` wakes it.

CI runs these checks on a pull request that can affect the app:

```bash
./gradlew :core:test :server:test :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:bundleRelease
```

While you work, run only what covers your change. To run one test class, name it: `./gradlew :core:test --tests '*ContractTest'`.

`./gradlew` gives each checkout its own Gradle daemon, in `android/.gradle/daemon`, so `./gradlew --stop` ends only the builds of the checkout you run it in. Android Studio and `gradlew.bat` use the folder all checkouts share. A daemon keeps its memory for ten minutes after a build, so stop it when you're done. `./gradlew wrapper` writes [gradlew](gradlew) anew: put the lines that set `org.gradle.daemon.registry.base` back after you update Gradle.

`app/src/main/assets/third-party-notices.txt` credits the software the app includes. Add to it with a new dependency.
