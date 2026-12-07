# Publishing and installing Ktav updates

Ktav's installed Windows build checks the public GitHub Releases page for
`dakulefsky/word`. The updater does not require a token, account sign-in, or a
running Otzaria installation.

## First installation

The updater first ships in Ktav 2.3.0. An already-installed 2.2.0 copy does
not contain updater code and therefore cannot update itself. Install 2.3.0
once using the published Windows installer. From 2.3.0 onward, later versions
can be downloaded and installed directly from inside Ktav.

## What the updater does

1. Checks the latest stable GitHub Release after startup and every six hours.
   The Tools menu also has **Check for Updates…** for a manual check.
2. Compares the release tag with the installed app version.
3. Downloads the version-matched `Ktav-Setup-<version>-x64.exe` and
   `SHA256SUMS` over HTTPS.
4. Verifies the installer against the release's SHA-256 manifest, then verifies
   the local installer again immediately before execution.
5. Before installation, the renderer snapshots the live editor DOM, saves the
   complete workspace, and writes the recovery journal. A failed save prevents
   the installer from starting.
6. Starts the same per-user NSIS installer in silent mode, targeting the
   current installation directory, then exits Ktav.

For safety, in-app installation is blocked while multiple Ktav windows are open. Ktav currently persists one shared workspace across windows, so concurrent multi-window editing is not safe; use one window and save or export any work in other windows before closing them.

The installer is configured to launch Ktav again after installation. If workspace or recovery verification fails, Ktav does not proceed with an update or silently close the window; it asks you to retry or keep working.

The portable executable and browser build are not self-updated. Use the
installer build for in-app updates. Ktav remains usable offline; failed or
unavailable update checks do not block startup or editing.

## Publishing a release

1. Update `version` in `package.json` (for example, `2.3.1`).
2. Commit and push the change to `main`.
3. Create and push the matching version tag:
   ```bash
   git tag v2.3.1
   git push origin v2.3.1
   ```
4. The Windows Actions workflow checks that the tag matches `package.json`,
   runs tests and TypeScript checks, builds the installer and portable EXE,
   packages the Otzaria companion plugin, and generates `SHA256SUMS`.
5. On a tag build, the workflow publishes a GitHub Release containing the
   installer, portable executable, Otzaria plugin, and checksum manifest.
6. Verify the release page contains all four asset types. Open an older
   installed Ktav version, choose **Tools → Check for Updates…**, download,
   and install the update.

The workflow uses the repository's built-in `GITHUB_TOKEN` with
`contents: write`; no personal access token or secret is embedded in Ktav.
The workflow must retain permission to publish releases.

## Security and limitations

- Update metadata and assets are fetched from GitHub over HTTPS.
- Asset redirects are restricted to GitHub's release-asset hosts.
- The downloaded installer must match the SHA-256 value in the release
  manifest; it is checked again before execution.
- SHA-256 protects against corruption and unexpected asset changes. It is not
  a substitute for Authenticode publisher signing. Windows code signing is
  not configured yet, so Windows may show its normal unknown-publisher
  warning.
- Do not publish a tag until the matching Windows workflow succeeds and the
  release assets have been checked.
- The end-to-end upgrade must still be tested on a real Windows installation;
  CI can verify the build and static updater tests but cannot prove the
  installer replaced a running installed copy successfully.
