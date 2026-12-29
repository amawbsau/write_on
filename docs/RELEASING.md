# Releasing the Windows app

The Windows app is published on this repository's [Releases page](https://github.com/amawbsau/write_on/releases) (owner decision, 26 December 2026). About drafti.ng names that page (ADR 0051). The app never looks there itself. A workflow publishes each release, when the owner starts it.

## The version

The version is `package.json`'s. About, the foot of Settings and `Write_On.exe`'s properties show it, and tests hold them to it.

The rule: **every release after 1.0.0 adds one to the last number** (1.0.0, 1.0.1, 1.0.2). A published version is never reused or replaced: a fix is a new release. The first two numbers change only if the owner asks.

To raise it, run `npm version patch --no-git-tag-version` (it changes `package.json` and `package-lock.json`) and merge that in a pull request before building.

## Making a release

The Release workflow (`.github/workflows/release.yml`) publishes the very file the Windows workflow (`.github/workflows/windows.yml`) built and tried on Windows. It never builds one.

Before you start, these are merged to `main`:

- the version you mean to publish, in `package.json`;
- its notes, in `docs/releases/<version>.md` ("The notes", below).

Then, on GitHub:

1. Open [**Actions**](https://github.com/amawbsau/write_on/actions) and choose **Release** in the list on the left.
2. Choose **Run workflow**, on the right. Leave the branch as `main`.
3. Leave the commit empty to publish the newest commit of `main`. To publish an earlier one, paste its full id.
4. Choose the green **Run workflow** button. It takes a few minutes.
5. Open the run. A green tick means it is published: the run's summary has the link, the commit and the SHA-256. A red cross means it isn't: the summary says why.

### What it checks

- The commit is on `main`, and its version has no release, draft or tag yet.
- The notes are there, with a place for the SHA-256.
- On `main`, the `checks`, `journeys` and `deploy` jobs of Checks passed for that commit.
- The newest Windows run for that commit passed and still has its zip, which GitHub keeps for 14 days.
- The zip it downloads has the SHA-256 that GitHub recorded when the Windows run kept it. It opens, and the app in it has the version and the commit's `write_on.html` as the build ships it, its script allowed by hash (ADR 0084).

Then it makes a draft release `v<version>` on that commit, uploads the zip as `Write_On-<version>-win32-x64.zip` and publishes the draft.

### If it refuses

Under **Not released** in the summary, nothing was made and nothing is public. Do what it says, then start again from step 1. Under **The release failed**, GitHub didn't answer as it should: the last two rows.

| It says | Do this |
|---|---|
| Checks, or the Windows run, hasn't finished | Wait for it. |
| Checks didn't pass, or never ran for this commit on `main` | Release the newest commit of `main`, or have the fault fixed first. |
| The app hasn't been tested on Windows at this commit, or the Windows run no longer has its zip | **Actions**, **Windows**, **Run workflow**: the branch `main`, and the commit's full id in the box. The Windows run starts by itself only when a file it is about changes. |
| The newest Windows run didn't pass | Have the fault fixed first. If the run was cancelled, start another as in the row above. |
| The version is already published | Raise the version ("The version", above). |
| There is already a draft release | On the [Releases page](https://github.com/amawbsau/write_on/releases), delete the draft. |
| The notes are missing, or have no place for the SHA-256 | Have them written and merged. That makes a new commit, which needs its own Windows run. |
| GitHub answered with an error | Start again. If it happens twice, have it looked at. |
| The release wasn't finished | Look at the Releases page. If the release says **Draft**, delete it. If it doesn't, it is published. |

## The notes

Each version's are in `docs/releases/<version>.md`, merged before the release. Write `@SHA256@` where the zip's SHA-256 goes: the workflow puts it in. In plain words, for someone who doesn't read code:

- **What changed** since the last release, as what a writer can now do or what no longer goes wrong.
- **Windows will warn you.** The app isn't signed, so Windows SmartScreen says "Windows protected your PC". Choose **More info**, then **Run anyway**, but only for a zip from this page whose SHA-256 matches.
- **Check the download.** In PowerShell: `Get-FileHash .\Write_On-<version>-win32-x64.zip -Algorithm SHA256`. It must match the SHA-256 in the notes (capitals don't matter). Write `@SHA256@` in the notes.
- **If you have an older copy.** Close it. Unzip the new one into its own folder beside the old one, not over it, and run `Write_On.exe` from there. Your drafts and settings aren't in the app's folder: they are in your Windows profile, in `%APPDATA%\drafti.ng`, so the new copy finds them. Make a backup first (Library › Back up all drafts). You can delete the old folder once the new one has opened your drafts.

`%APPDATA%\drafti.ng` is Electron's default place for an app named `drafti.ng` (`productName` in `package.json`). `electron/main.js` moves it only for the tests (`WRITE_ON_USER_DATA`).
