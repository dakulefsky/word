# Ktav in-app updates

## Public release feed

The source repository `dakulefsky/word` is public, so installed Ktav clients can query its GitHub Releases API without authentication. The updater does not need—and must not contain—a personal access token.

The in-app updater is **not currently operational** until the first stable public GitHub Release is published with the required Windows installer and checksum manifest. The update check uses GitHub's `/releases/latest` endpoint. A public repository by itself is not enough: there must be a published, non-draft, non-prerelease stable release. The release must include:

- A Windows installer named `Ktav-Setup-<version>-<architecture>.exe`
- A `SHA256SUMS` manifest containing the exact installer filename and SHA-256 hash

Until the first stable release with those assets is published, the app should report that no public latest release exists. This is expected; it is not an authentication failure.

## Release process

The Windows workflow validates that the release tag matches `package.json`, packages the installer, generates `SHA256SUMS`, and publishes the installer and manifest to GitHub Releases when run for a release tag. The first public release still needs to be created and verified.

Do not embed a personal access token or other long-lived GitHub credential in the desktop application. That would expose the credential to anyone who can inspect the installed app.

## Existing client safeguards

- Update metadata and assets are fetched over HTTPS.
- Installer redirects are restricted to known GitHub release-asset hosts.
- The installer must match its SHA-256 manifest and is checked again before execution.
- The workspace and recovery journal are saved and read-verified before installation.
- In-app installation is blocked while multiple Ktav windows are open.
- Portable and browser builds are not self-updated.
- Windows code signing is not configured yet, so Windows may show its normal unknown-publisher warning.

## Release validation still required

After the first public release is published, verify release detection, download, checksum rejection for a deliberately corrupted test asset, install, restart, version reporting, and document preservation on a real Windows installation. CI packaging success alone does not prove an installed upgrade works.
