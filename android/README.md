# Signal K for Android

The phone and tablet app, in Jetpack Compose and Material 3. The [plan](../docs/native/PLAN.md) says what gets built and when, and the [design system](../docs/native/design-system.md) says how the web UI's design becomes native.

- `app/` is the app.
- `core/` is a Kotlin module with the rules the web UI and both apps share, and no Android in it.
- `contract/` and `upstream.lock.json` are the shared tokens and cases from the web commit this app matches. `node scripts/native.mjs pin android <commit>` changes them; don't edit them by hand. After moving the pin, merge with a merge commit: a squash or rebase replaces the commit it names.
- `parity.md` says how each page compares with the web UI.

You need Java 21 and an Android SDK, with `ANDROID_HOME` set. From this folder:

```bash
./gradlew :app:installDebug
```

The checks CI runs:

```bash
./gradlew :core:test :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
```
