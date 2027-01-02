# Running iOS jobs on our own Mac

GitHub often has no Mac free, and the ones it has are several times slower, so iOS jobs go to a Mac of ours. It runs the app's tests for commits on `main`, for the nightly builds, and for pull requests that people open from a branch in this repository. It also signs and uploads the builds for TestFlight. GitHub's Macs test what ours may not: pull requests from forks and bots, those that change [ios-app.yml](../../.github/workflows/ios-app.yml), and runs started by hand on another branch. They also take an upload that ours doesn't.

[ci-mac.mjs](../../scripts/ci-mac/ci-mac.mjs) is the program that does it, and needs nothing but Node.js, [Tart](https://tart.run) and [Softnet](https://github.com/cirruslabs/softnet).

## What happens to a job

1. **Find a Mac**, in the [Native apps workflow](../../.github/workflows/native.yml), waits up to three minutes for one of ours to answer. One run at a time does this, the nightly's tests among them. The others show it as pending, [in the order they came](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency), and hold none of the [20 jobs](https://docs.github.com/en/actions/reference/limits#job-concurrency-limits-for-github-hosted-runners) that GitHub runs at once for the whole organization. Their three minutes start when their turn comes. **Find a Mac to upload**, in the [Nightly workflow](../../.github/workflows/nightly.yml), asks for an upload, and never waits for a turn.
2. On our Mac, the program looks for such runs every 15 seconds, or every minute while it is busy, and takes uploads first, then the oldest. If it is busy, or short of memory or disk, it says every three minutes that the run is in line. The run then waits up to three hours for it. Ten minutes without a word ends the wait, not counting time when GitHub refuses to answer. When there is room, it copies the prepared virtual Mac, starts the copy, and tries to reach the Mac and the home network from inside it. If it reaches anything, it stops there.
3. It registers a runner that takes one job, for that run only, and marks the commit with a status named after the run. The workflow sees the status and sends the job. These statuses also show up among a pull request's checks, always as passed.
4. When the job ends, the copy is deleted.

If no Mac answers, a test run fails and says that the app wasn't tested. An upload goes to GitHub's.

If our Mac runs low on memory during a test job, the program stops the job, and it can take GitHub ten minutes to notice. **Find a Mac again** then waits up to three hours for the same Mac, and the job starts over there. The Mac doesn't answer if a step had already failed, if the job ran out of time, or if the program has restarted since. Without an answer, or if the second try is stopped too, the run fails and says why. Unless one of its steps failed or ran out of time, that says nothing about the app, so run all jobs again, or start a new run of the nightly. An upload isn't tried again on ours, and goes to GitHub's.

If memory runs low before the job has begun, the run stays in line, and our Mac takes it once more when there is room.

The simulator on GitHub's Macs can take 20 minutes to be ready for notifications while other work keeps the Mac busy. [start-simulator.sh](../../scripts/start-simulator.sh) starts it before the app's build and waits for that, or the alarm tests fail with "Alerts are not on".

A test that fails on ours fails the run. To try it again, run all jobs again, not only the failed ones.

There is one gap. If our Mac goes away between answering and getting the job, which takes about a minute, or longer while GitHub refuses to answer, GitHub keeps the job waiting for up to a day. The program looks for such a job when it is back, and tries to take it three times. If a run is stuck on "iOS app on our Mac", "iOS app again on our Mac" or "Upload on our Mac", cancel it and start it again.

One virtual Mac runs at a time. If the Mac runs low on memory while it's running, the program stops it before anything else has to stop. Its log then says which programs used the most, how much each used when the virtual Mac started, and the folder each runs in.

## What runs

A push to `main` or to a pull request tests the iOS app if the change touches something those tests read, which [affects-native.sh](../../scripts/affects-native.sh) decides. There are two exceptions, and [ios-runs.mjs](../../scripts/ios-runs.mjs) finds both:

- **The same files have passed.** A run whose iOS tests pass leaves a record named after those files and our plugin's, which the test servers load. It is an artifact that lasts a week. A push with exactly the same files doesn't test them again. That is most often a pull request that was up to date when it was merged, or one that got a push that changes nothing for the app after its tests had passed. The run says so, and links to the one that passed. Records from forks don't count. A run started again leaves none. A pull request into a branch other than `main` leaves none either, and is always tested.
- **A newer push tests the app.** A push to a pull request stops the run of the one before, even on a Mac. On `main`, the [Older iOS runs workflow](../../.github/workflows/older-ios-runs.yml) stops the runs of older commits that are still in line for a Mac, once the newer run is in line too and their other jobs have passed. They show as cancelled. One that has been given to a Mac, ours or GitHub's, goes on, and so does one in which something failed.

A run on `main` lists the merges that changed those files since the last pass on record. If the iOS tests don't pass, the error names them, because any of them can be the cause.

A run started by hand, one started again with all its jobs, and the nightly always test the app. The tests also use the Mac's own Xcode and the web UI as it is at that commit, which the record says nothing about. The app opens a few pages of the web UI, and the browser tests cover those. A problem there shows up the next time the app is tested.

## Keeping strangers' code out

This repository is public, and a pull request from a fork can change the workflow and name any runner. These keep it away:

- **The runner group** lets in one workflow, [ios-app.yml](../../.github/workflows/ios-app.yml), as it is on `main`. GitHub enforces this, so a changed copy in a pull request gets no runner. The program checks the group before it registers a runner.
- **ios-app.yml** sends only `main`'s own commits to our Macs, and pull requests whose branch is in this repository, when a person opened them and a person's push, or reopening, started the run. A fork can call the copy on `main`, but can't change what it checks.
- **The program** starts a runner only when a run in this repository, started by a person or by `main`, asks for one. So there is usually none to take a job.
- **The virtual Mac** is new for each job, and can't reach the Mac it runs on or the home network. This also covers the packages that the tests install.

Don't add other workflows to the group, and don't register a runner outside it.

Everyone who can push a branch here can run code in the virtual Mac. A pull request that changes ios-app.yml tests its own copy on GitHub's Macs, because ours take only the copy on `main`.

## The signing keys

An upload needs five secrets: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY`, `SIGNING_P12` and `SIGNING_P12_PASSWORD`. [Releasing](releasing.md#testflight) says what they hold.

- **How they get here.** GitHub keeps them in the `testflight` environment, and sends them to the runner in the virtual Mac when the upload job starts. They aren't in the prepared virtual Mac, and nobody copies them to ours.
- **Who gets them.** Only a job that names the environment, in a run on `main`. GitHub refuses it to every other branch, tag and pull request. ios-app.yml also uploads only for a nightly run, on a schedule or started by hand.
- **What can read them.** The upload job, which runs the code on `main`, the two GitHub actions it uses, and Xcode. It installs no packages. Tests never share its virtual Mac. The Mac that it runs on can read them too: while the job runs, so could anyone who has an account there with the program's rights, and any program running as that account.
- **Where they go.** They are deleted with the virtual Mac when the job ends. The disk isn't wiped, so parts can stay in its free space until something else is written there. Turn on FileVault, or use an encrypted disk for Tart's folder, if someone could take the Mac or its disk.

## Setting it up

You need to own the GitHub organization and be able to use `sudo` on the Mac. The Mac needs about 13 GB of memory to spare when a job starts, 4 of them for its other programs to grow into, and 150 GB of disk. It has to log in by itself after a restart.

1. Install Tart, and prepare the virtual Mac, as in [Updating](#updating).
2. Write `~/.config/ci-mac/config.json`. `DEFAULTS` in the program lists the settings. The ones that differ between Macs are:

   ```json
   { "name": "mac-1", "tart": "/path/to/tart", "tartHome": "/path/to/tart/home", "base": "ci-mac-base", "limitMB": 50000 }
   ```

3. Install Softnet, which blocks the network and needs to start as root. Download it from [its releases](https://github.com/cirruslabs/softnet/releases), check it against the checksum there, and run this beside it:

   ```bash
   sudo sh -c 'install -d -o root -g wheel -m 755 /usr/local/libexec /usr/local/libexec/ci-mac && install -o root -g wheel -m 4755 softnet /usr/local/libexec/ci-mac/softnet'
   ```

4. Check the block. Turn on Remote Login or Screen Sharing on this Mac if both are off, because the check needs something to try to reach. This starts a virtual Mac and tries this Mac and the network from inside it. Go on only if it says that the block works:

   ```bash
   node scripts/ci-mac/ci-mac.mjs check
   ```

5. In the organization's settings, under **Actions > Runner groups**, create a group called `ios-ci`. Give it this repository only, allow public repositories, and select one workflow: `openwatersio/signalk-ui/.github/workflows/ios-app.yml@refs/heads/main`.
6. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) that belongs to the organization and covers this repository only. It needs **Actions: read** and **Commit statuses: write** for the repository, and **Self-hosted runners: write** for the organization. Save it:

   ```bash
   (umask 077 && pbpaste > ~/.config/ci-mac/token)
   ```

7. Start the program. It also starts at login:

   ```bash
   node scripts/ci-mac/ci-mac.mjs install
   ```

8. Let the workflow look for our Macs:

   ```bash
   gh variable set CI_MAC --repo openwatersio/signalk-ui --body on
   ```

To test it, run `gh workflow run native.yml --ref main`.

### Another Mac

Do the same there with its own `name` and token, without steps 5 and 8. If two answer the same run, one gets the job and the other stops when it sees that.

## Stopping it

To stop using our Macs, and send everything to GitHub's:

```bash
gh variable set CI_MAC --repo openwatersio/signalk-ui --body off
```

Test runs that are in line by then still wait for ours. Cancel them and run all their jobs again.

To keep one Mac from taking new jobs while it finishes the one it has, create `~/.config/ci-mac/paused`. Delete the file to go on. The test run that is asking fails within ten minutes, and then each of the others three minutes after its turn comes. Uploads go to GitHub's Macs.

`~/Library/Logs/ci-mac/service.log` has what the program did, and the same folder has GitHub's runner log for each of the last 20 jobs.

## Updating

The program runs from its own copy, so a change here reaches a Mac only when someone runs `install` there again. Read what changed first. Do it soon after a change to [find.sh](../../scripts/ci-mac/find.sh) or the workflows is merged, because the program and they have to agree.

Once a month, and when the [version of Xcode](https://github.com/cirruslabs/macos-image-templates) or iOS changes, make a new virtual Mac. GitHub stops giving jobs to a runner 63 days after a newer one comes out.

1. Pause the Mac, as above, and wait for its job to finish. If `tartHome` in `config.json` isn't Tart's own folder, set `TART_HOME` to it in both terminals below.
2. Make a copy of Cirrus Labs' image, with the macOS and Xcode versions you want, and start it. Give each one a new name, such as today's date:

   ```bash
   tart clone ghcr.io/cirruslabs/macos-golden-gate-xcode:27.3 ci-mac-261223 && tart set ci-mac-261223 --memory 8192 --cpu 6 && tart run --no-graphics ci-mac-261223
   ```

3. In another terminal, install the iOS simulator if the image has none, then shut it down:

   ```bash
   tart exec ci-mac-261223 bash -lc 'xcrun simctl list devices available | grep "iPhone 18 Pro" || xcodebuild -downloadPlatform iOS' && tart stop ci-mac-261223
   ```

4. Set `base` to its name in `config.json`, run `install` again, and delete the `paused` file. Delete the old one with `tart delete` after a job has passed. If jobs fail instead, set `base` back.

## Removing it

1. Set `CI_MAC` to `off`, as above.
2. Stop the program: `node scripts/ci-mac/ci-mac.mjs uninstall`.
3. Delete the token on GitHub, and the runner group if no other Mac uses it.
4. Delete the virtual Macs with `tart delete`, then `~/.config/ci-mac`, `~/.local/share/ci-mac` and `~/Library/Logs/ci-mac`.
5. Remove Softnet: `sudo rm -r /usr/local/libexec/ci-mac`.
