# Ktav in-app updates

## Public release feed

The source repository `dakulefsky/word` is public, so installed Ktav clients can query its GitHub Releases API without authentication. The updater does not need—and must not contain—a personal access token.

The update check uses GitHub's `/releases/latest` endpoint. A public repository by itself is not enough: there must be a published, non-draft, non-prerelease stable release. The release must include:

- A Windows installer named `Ktav-Setup-<version>-<architecture>.exe`
- A `SHA256SUMS` manifest containing the exact installer filename and SHA-256 hash

Until the first stable release with those assets is published, the app should report that no public latest release exists. This is expected; it is not an authentication failure.

## Release process

The Windows workflow validates that the release tag matches `package.json`, packages the installer, generates `SHA256SUMS`, and publishes from a version tag or an explicitly pushed matching `release/vX.Y.Z` branch.

Ktav 2.3.2 accepts installers up to 1 GiB. Windows CI checks the installer against the same limit before publication. A copy of Ktav that still enforces the 350 MiB cap needs an over-the-top manual install if the replacement installer exceeds that cap.

Do not embed a personal access token or other long-lived GitHub credential in the desktop application. That would expose the credential to anyone who can inspect the installed app.

## Existing client safeguards

- Update metadata and assets are fetched over HTTPS.
- Installer redirects are restricted to known GitHub release-asset hosts.
- The installer must match its SHA-256 manifest and is checked again before execution.
- The workspace and recovery journal are saved and read-verified before installation.
- In-app installation is blocked while multiple Ktav windows are open.
- Portable and browser builds are not self-updated.
- Release builds use Authenticode when the Windows signing certificate and password are configured in CI. Windows may show an unknown-publisher warning for unsigned builds.

## Release validation still required

The Windows release workflow checks an in-place installation from the previous public release when one exists. It verifies the previous installer’s checksum, saves a test manuscript, and checks that the new installed version reopens it. The live update check and download still need verification on the public feed after publication.
