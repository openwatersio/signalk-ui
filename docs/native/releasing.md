# Releasing the apps to testers

The [Nightly workflow](../../.github/workflows/nightly.yml) uploads the iOS app to TestFlight and the Android app to Google Play's internal testing. Those testers are people we add. Neither upload reaches the public stores, and [the public tests](#public-tests) get only the builds someone picks for them.

## What a night does

It runs at 10:47 UTC on the latest commit on `main`.

1. **Chooses.** An app goes up if its folder changed since its last upload, other than the notes beside its code, and if it is switched on in the `NIGHTLY_APPS` variable. One whose last upload failed goes up too, because the store may have taken that build. An app that hasn't changed goes up again after about a month, because TestFlight builds stop working after 90 days.
2. **Tests** each app it is about to upload, the same way a pull request does. An app that fails isn't uploaded.
3. **Uploads** each app on its own, so a problem with one doesn't hold back the other. Only one run goes at a time. The next one waits, and a newer one takes its place. Testers see [the text for that app](#what-testers-read), and under it the titles of the pull requests that changed the app since the last build. The iOS app is built and signed on [our own Mac](ci-mac.md), or on GitHub's when ours doesn't answer. If ours goes away in the middle, GitHub's build may be refused because Apple has that number already. Start a new run then.

Both apps get the same build number: the date and the quarter hour, in UTC. 26122343 is December 23, 2026, at 10:45. It only goes up. The version people see is `MARKETING_VERSION` in the Xcode project and `versionName` in [build.gradle.kts](../../android/app/build.gradle.kts), and both change by hand.

To upload now, changed or not:

```bash
gh workflow run nightly.yml --ref main -f app=both
```

`app` is `ios`, `android` or `both`. If a run fails, start a new one. Running an old one again is refused, because it would upload its old commit. GitHub stops scheduled workflows after 60 days without activity in the repository, and says so on the Actions tab.

## What testers read

Each build comes with a text for people who have never seen the app. TestFlight shows it as **What to Test**, and Google Play as the release notes. Edit it in a pull request:

- [ios.txt](testers/ios.txt), up to 4,000 characters. Keep it to what fits on a phone's screen.
- [android.txt](testers/android.txt), up to about 400 characters. Google Play takes 500, and the titles need the rest.

When a change to ios.txt is merged, the [Tester notes workflow](../../.github/workflows/tester-notes.yml) also puts it on the newest TestFlight build, and keeps the list of changes under it. Android testers see it with the next upload, and a changed text alone doesn't start one.

The newest build isn't always the one in the public test. To change the text there, edit that build's **What to Test** in App Store Connect.

## Privacy

Both stores and the last row of Settings in the apps link to [the privacy policy](../../PRIVACY.md). The stores also ask what the apps collect. When an app starts to send, keep or ask for something new, change the policy in the same pull request, then check the answers in both stores and in [PrivacyInfo.xcprivacy](../../ios/SignalK/PrivacyInfo.xcprivacy).

## Switching it on

Each app can be set up and switched on by itself. The app ID on both stores is `io.openwaters.signalk`, and it can't change after the first upload.

### TestFlight

The distribution certificate and the App Store Connect key belong to the Open Waters team (`Z59BQLF5VQ`), not to one app, so Slackwater's work here too.

1. In the [developer portal](https://developer.apple.com/account/resources/identifiers/list), register the App ID `io.openwaters.signalk` and turn on **Time Sensitive Notifications**.
2. Under **Profiles**, create an **App Store Connect** distribution profile for it with the team's distribution certificate, and name it exactly `Signal K App Store`. The workflow downloads it by that name. Make it again after adding a capability to the App ID or renewing the certificate.
3. In [App Store Connect](https://appstoreconnect.apple.com/apps), create the app with that ID.
4. On its **TestFlight** tab, create an internal group with automatic distribution, and add people. They have to be users of the App Store Connect team, up to 100. Internal builds need no review.
5. Create the GitHub environment and its secrets:

   ```bash
   gh api -X PUT repos/openwatersio/signalk-ui/environments/testflight -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
   ```

   ```bash
   gh api -X POST repos/openwatersio/signalk-ui/environments/testflight/deployment-branch-policies -f name=main
   ```

   | Secret | Holds |
   | --- | --- |
   | `ASC_KEY_ID`, `ASC_ISSUER_ID` | The App Store Connect key's ID and issuer |
   | `ASC_KEY` | The contents of its `.p8` file |
   | `SIGNING_P12` | The certificate and its private key as a `.p12` file, in base64 |
   | `SIGNING_P12_PASSWORD` | That file's password |

   Set each with `gh secret set <name> --env testflight`, which asks for the value. Only `main` can use the environment, so a workflow on another branch can't read them.

### Google Play

1. In [Play Console](https://play.google.com/console), create the app. Its ID comes from the first bundle.
2. Make an upload key, outside the repository, and keep it in the organization's password manager:

   ```bash
   keytool -genkeypair -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 10000 -alias upload -keystore signalk-upload.p12
   ```

3. Create the GitHub environment, for `main` only:

   ```bash
   gh api -X PUT repos/openwatersio/signalk-ui/environments/play -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
   ```

   ```bash
   gh api -X POST repos/openwatersio/signalk-ui/environments/play/deployment-branch-policies -f name=main
   ```

   ```bash
   base64 < signalk-upload.p12 | gh secret set UPLOAD_KEYSTORE_BASE64 --env play --repo openwatersio/signalk-ui
   ```

   ```bash
   gh secret set UPLOAD_KEYSTORE_PASSWORD --env play --repo openwatersio/signalk-ui
   ```

4. Upload the first bundle by hand, which is the only way Google Play takes it. Run the workflow for `android`: its last step fails, but the signed bundle is on the run's page as `android-signed`. In Play Console, create a release under **Testing > Internal testing** with it, and add testers there, up to 100.
5. Fill in what Play Console asks for under **App content**. The alerts service needs a declaration for its `connectedDevice` foreground service with a [short video of it working](#the-alerts-video), and another for full-screen notifications.
6. Let GitHub act for Google Play without keeping a Google key. In a Google Cloud project that belongs to Open Waters, with `PROJECT_ID` and `PROJECT_NUMBER` replaced:

   ```bash
   gcloud services enable androidpublisher.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project=PROJECT_ID
   ```

   ```bash
   gcloud iam service-accounts create signalk-play-upload --display-name="Signal K Play upload" --project=PROJECT_ID
   ```

   The pool is this repository's own, so no other repository's rules let anyone into it:

   ```bash
   gcloud iam workload-identity-pools create signalk-ui --location=global --display-name="Signal K UI" --project=PROJECT_ID
   ```

   `1505751692` is this repository's ID, which stays the same if it is renamed:

   ```bash
   gcloud iam workload-identity-pools providers create-oidc github --location=global --workload-identity-pool=signalk-ui --issuer-uri="https://token.actions.githubusercontent.com" --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" --attribute-condition="assertion.repository_id == '1505751692' && assertion.environment == 'play' && assertion.ref == 'refs/heads/main'" --project=PROJECT_ID
   ```

   ```bash
   gcloud iam service-accounts add-iam-policy-binding signalk-play-upload@PROJECT_ID.iam.gserviceaccount.com --role=roles/iam.workloadIdentityUser --member="principalSet://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/signalk-ui/attribute.repository_id/1505751692" --project=PROJECT_ID
   ```

7. In Play Console, under **Users and permissions**, invite `signalk-play-upload@PROJECT_ID.iam.gserviceaccount.com`. Give it only this app, and only **Release apps to testing tracks**.
8. Set the `play` environment's variables with `gh variable set <name> --env play`:

   | Variable | Holds |
   | --- | --- |
   | `PLAY_WORKLOAD_IDENTITY_PROVIDER` | `projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/signalk-ui/providers/github` |
   | `PLAY_SERVICE_ACCOUNT` | `signalk-play-upload@PROJECT_ID.iam.gserviceaccount.com` |
   | `PLAY_RELEASE_STATUS` | `draft` if Google Play answers that it takes only drafts, which it can until the app's setup is finished. Someone then has to release each build in Play Console. Otherwise leave it out |

### The alerts video

[alerts-video.mjs](../../scripts/alerts-video.mjs) records it on an emulator. Record it again when a release changes how a phone finds a boat, pairs with it, shows an alarm, or turns alerts off, then put the new link in the declaration.

On a Mac, start the server and the emulator from Terminal. macOS can keep programs that other apps start off the local network, and then the phone finds no boats.

1. Start a test boat, with a port that nothing else uses:

   ```bash
   SIGNALK_DEV_DIR=.signalk/video SIGNALK_DEV_NAME=Aurora PORT=3019 npm run server
   ```

2. Start an emulator in English that runs Android API 37 or later with a 1080 × 1920 screen, and install the build to show on it. Keep one for this, since recording clears the app's data and changes some of the emulator's settings.
3. Record, with the emulator's name from `adb devices`. The script needs `adb` on your path, or `ANDROID_HOME`:

   ```bash
   ANDROID_SERIAL=emulator-5554 PORT=3019 npm run video:alerts
   ```

4. Watch `.signalk/alerts-video.webm` with the sound on. The list of boats shows every one on your network, so check that you're happy for their names to be seen.

### Turning on the nights

Run the workflow by hand until the app arrives on a phone. Then list the apps that should go up on their own:

```bash
gh variable set NIGHTLY_APPS --repo openwatersio/signalk-ui --body "ios android"
```

## Public tests

The [README](../../README.md#install) tells people how to join. A build that goes to a public test is a nightly someone has picked.

### iPhone and iPad

Anyone can join with the public link in the README, once its group has a build that Apple has approved. Without one, the link says that the beta isn't accepting new testers.

The nightly doesn't add builds to that group. To give it a newer one, in [App Store Connect](https://appstoreconnect.apple.com/apps):

1. On the app's **TestFlight** tab, under **External Testing**, choose the group with the public link.
2. Click **Add Builds** and choose the build.
3. Keep the **What to Test** text the build came with, which is [ios.txt](testers/ios.txt) and the list of changes.
4. Tick **Automatically notify testers** and submit it. Apple reviews the first build of each version in full, and may let later builds of that version through without one.

A build stops working after 90 days, so the group needs a newer one before then. The nightly's own monthly upload doesn't reach it.

### Android

Anyone can join Google Play's open testing from [the store page](https://play.google.com/store/apps/details?id=io.openwaters.signalk), which the README links to.

The nightly doesn't add builds to it. To give it a newer one, in [Play Console](https://play.google.com/console):

1. Under **Testing > Internal testing**, choose **Promote release > Open testing** on the newest build.
2. Cut the list of changes from the release notes. It is made of commit titles, and everyone in the test can read it.
3. Save it, then go to **Publishing overview** and submit it for review. It goes out by itself when Google approves it.
4. Check that **Testing > Open testing** says **Active**. If it says that the track is paused, choose **Resume track** and submit that too. Nobody can join while it is paused.

A [Google Group](https://groups.google.com/g/signalk-android) tells people about the test. Anyone can join it, and only its owners can post or see who has joined.

### The name

Both apps are called Signal K, which needs the Signal K project's agreement. The store releases wait for it. The public tests don't. Without it, the apps get [a name and icon of their own](PLAN.md#risks) and keep their ID.
