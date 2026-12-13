# Combined Suite Installer — Payload Plan

Status: planning baseline only. No installer payloads are downloaded or redistributed by this document.

## Current published release baseline

The latest published release assets inspected on 13 December 2026 are:

| Application | Release | Windows setup size |
|---|---:|---:|
| Ktav | v2.3.3 | 583,071,870 bytes |
| Otzar Seforim | v1.3.6 | 177,924,542 bytes |
| ShiurPlayer | standalone-v0.9.29 | 58,211,840 bytes |
| **Three setup files** | | **819,208,252 bytes (~781 MiB)** |

The corresponding source archives currently published alongside Ktav and ShiurPlayer add another 386,924,529 bytes. With those archives, the current app payload set is approximately 1.12 GiB before the Suite Home installer, license files, documentation, and free space.

**USB sizing:** a 1 GB drive is not sufficient. A 4 GB drive is the practical minimum for this baseline; 8 GB is the safer distribution choice for future versions and additional documentation.

Exact asset names, SHA-256 digests, and sizes are pinned in `payloads-baseline.json`.

## Important release coordination

These published releases predate the pending Suite Home app-switcher changes:

- Ktav's Suite Home command is in the Suite foundation PR.
- Otzar Seforim's Suite Home command and shared interface typography are in [PDF PR #21](https://github.com/dakulefsky/PDF/pull/21).
- ShiurPlayer's Suite Home command is in [ShiurPlayer PR #4](https://github.com/dakulefsky/ShiurPlayer/pull/4).

Do not bundle the current release set as the final Suite release. First merge and publish a coordinated set containing the protocol shortcuts, then update the payload manifest and hashes.

## Installer architecture

The eventual Suite installer should:

1. Verify its signed payload manifest before running any component installer.
2. Install the three existing applications using their existing verified installers, preserving each application's own runtime and updater.
3. Install Suite Home and register the `sefer-suite://home` protocol.
4. Write a small Suite manifest containing app IDs, installed versions, and resolved executable paths.
5. Offer repair and component selection.
6. Preserve all existing user data during install, repair, update, and uninstall.
7. Keep activation separate from payload installation until the dealer/end-user offline activation process is finalized.

The installer must not fetch application binaries from the internet on the end-user computer. The USB package is self-contained.

## Licensing and offline activation

The selected commercial model is perpetual, computer-bound licensing with dealer and end-user activation. A USB file alone cannot enforce one-time use: the entitlement needs a signed activation record and a controlled redemption process.

The installer must not invent a device fingerprint, silently contact a server, or collect hardware identifiers. Implement activation only after the exact offline challenge-response flow and privacy behavior are specified.

## Release integrity

- Pin exact tags and asset names; never use a moving "latest" URL in the final installer.
- Verify every binary against a SHA-256 digest before installation.
- Preserve the corresponding KleiKodesh, Hspell, and ShiurPlayer source archives supplied with the current release set.
- Preserve each application's existing updater and bug-fix policy.
- Produce a final inventory with file size and SHA-256 for every USB payload.
