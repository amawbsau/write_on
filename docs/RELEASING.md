# Releasing the Windows app

The Windows app is published on this repository's [Releases page](https://github.com/amawbsau/write_on/releases) (owner decision, 26 December 2026). About Write_On names that page (ADR 0051). The app never looks there itself. The orchestrating session makes each release.

## The version

The version is `package.json`'s. About, the foot of Settings and `Write_On.exe`'s properties show it, and tests hold them to it.

The rule: **every release after 1.0.0 adds one to the last number** (1.0.0, 1.0.1, 1.0.2). A published version is never reused or replaced: a fix is a new release. The first two numbers change only if the owner asks.

To raise it, run `npm version patch --no-git-tag-version` (it changes `package.json` and `package-lock.json`) and merge that in a pull request before building.

## Making a release

1. Choose a commit on `main` whose checks are green, with the version you mean to publish in `package.json`. Check it out clean and run `npm ci`.
2. Run `npm run test:package`. It builds the app, then runs the package tests and the desktop (Electron) tests against the built app. All must pass, none skipped.
3. Copy `dist/Write_On-win32-x64.zip` to `Write_On-<version>-win32-x64.zip`. Take its SHA-256: `sha256sum Write_On-<version>-win32-x64.zip`.
4. On the Releases page, publish a release with the tag `v<version>` on that commit, the copied zip and the notes below. Publish the zip you tested: don't rebuild.

### The zip Windows tested

The tests in step 2 run on Linux, where `Write_On.exe` can't. The Windows workflow (`.github/workflows/windows.yml`) builds the same zip on Windows and tries it there: it unzips it, starts `Write_On.exe`, types a word and finds it at the next start. It also runs the desktop tests on the packaged app, and the browser launcher. It isn't a required check, so look at it before a release: on the Actions page, choose **Windows**, then **Run workflow**, with the commit in `ref`.

When all of it passes, the run keeps `Write_On-win32-x64.zip` for 14 days, with its version, commit and SHA-256 in the run's summary. Publish that file rather than one built elsewhere: check that the commit is the one you chose, download the zip from the run, check its SHA-256 against the summary, and go on from step 3 with it.

## The notes

In plain words, for someone who doesn't read code:

- **What changed** since the last release, as what a writer can now do or what no longer goes wrong.
- **Windows will warn you.** The app isn't signed, so Windows SmartScreen says "Windows protected your PC". Choose **More info**, then **Run anyway**, but only for a zip from this page whose SHA-256 matches.
- **Check the download.** In PowerShell: `Get-FileHash .\Write_On-<version>-win32-x64.zip -Algorithm SHA256`. It must match the SHA-256 written here (capitals don't matter). Write the SHA-256 in the notes.
- **If you have an older copy.** Close it. Unzip the new one into its own folder beside the old one, not over it, and run `Write_On.exe` from there. Your drafts and settings aren't in the app's folder: they are in your Windows profile, in `%APPDATA%\Write_On`, so the new copy finds them. Make a backup first (Library › Back up all drafts). You can delete the old folder once the new one has opened your drafts.

`%APPDATA%\Write_On` is Electron's default place for an app named `Write_On` (`productName` in `package.json`). `electron/main.js` moves it only for the tests (`WRITE_ON_USER_DATA`).
