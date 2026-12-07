# Ktav in-app updates

## Current limitation

The in-app updater code is present, but it is **not currently operational** while
`dakulefsky/word` remains a private repository. The installed app requests the
GitHub Releases API without authentication; GitHub does not expose private
repository releases to that request. A private-repository 404 is therefore not
evidence that no release exists.

Do not embed a personal access token or other long-lived GitHub credential in
the desktop application. That would expose the credential to anyone who can
inspect the installed app.

## Required before enabling updates

Choose and configure a release feed that installed clients can access without
source-repository credentials, for example a separate public release-only
repository or a controlled HTTPS update service. The build workflow must have
explicit permission to publish assets to that feed. Keep the checksum manifest,
trusted-host validation, local SHA-256 re-verification, workspace save check,
and single-window install guard.

Until that feed is configured and tested, distribute new versions manually
using the installer through a channel users can access.

## Existing client safeguards

- Update metadata and assets are fetched over HTTPS.
- Installer redirects are restricted to known GitHub release-asset hosts.
- The installer must match its SHA-256 manifest and is checked again before
  execution.
- The workspace and recovery journal are saved and read-verified before
  installation.
- In-app installation is blocked while multiple Ktav windows are open.
- Portable and browser builds are not self-updated.
- Windows code signing is not configured yet, so Windows may show its normal
  unknown-publisher warning.

## Release validation still required

After a public feed is configured, verify release detection, download,
checksum rejection for a deliberately corrupted test asset, install, restart,
version reporting, and document preservation on a real Windows installation.
CI packaging success alone does not prove an installed upgrade works.
