# Combined Sefer Suite Windows candidate

The combined NSIS installer packages Suite Home and exact builds of Ktav, Otzar Seforim and ShiurPlayer. It works from local payloads, offers component checkboxes, and supports Home-only or selected-app installation. Each application keeps its own engine, profile, executable and update channel. Removing Suite Home does not remove those applications or their data.

## Build and inspect

The `suite-candidate.yml` workflow builds the immutable revisions in `cohort.json`, gathers their installers and corresponding component source archives, and runs:

```sh
node --test suite/installer/test/*.test.cjs
node suite/installer/stage.cjs <downloaded-artifacts> suite/installer/cohort.json
cd suite/home
npm ci
npx electron-builder --win nsis --x64 --publish never --config ../installer/combined.config.cjs
```

Generate the Windows icon with `suite/home/scripts/create-icon.ps1` before packaging. Output is `suite/home/release-complete/Sefer-Suite-Complete-0.2.0-candidate.exe`. The workflow uploads the actual installer, SHA-256/size inventory, payload inventory and Windows integration results. A workflow being present or a build starting is not evidence that its smoke tests passed; inspect that run's result.

Payload staging signs the exact manifest with an ephemeral candidate key; the installer pins its public key and verifies every selected installer and source archive before executing anything. The private candidate key is discarded. This protects payload integrity within that candidate; it does not replace production Authenticode signing or establish a trusted release publisher.

## Installation and preservation

Home is always installed. Interactive installation offers three component checkboxes. Automation supports `/S /currentuser /COMPONENTS=none`, `ktav`, or comma-separated known application IDs. Unknown selections are rejected. The combined candidate supports the current Windows account only; it rejects `/allusers` before installation. App installers use their existing per-user installation paths and silent modes.

The runtime checks again immediately before each component install, refuses to replace an app with an unknown version or while it is running, skips a newer installed version, and records partial failures honestly. It does not kill apps, remove profiles or roll back by deleting installed applications. A failed component can be retried after closing it. Diagnostics are local at `%LOCALAPPDATA%\SeferSuite\last-install-error.json`.

The Windows smoke script first opens the actual component-selection page, changes a checkbox, goes Back and forward, and verifies that the choice is retained before canceling. It then checks Home-only, Ktav-only, all-component installation, repair, detection, English/Hebrew RTL, original-window foreground reuse, maximized state, usable-desktop player bounds, preservation markers and independent Ktav/PDF/player startup after removing Home. ShiurPlayer's separate Windows job checks its native UI, VLC and installer. The native checkbox regression and silent selection checks complement one another; a complete human installer review and physical-PC acceptance remain outstanding. The smoke script blocks outbound traffic for Setup, Home, the component installers, apps and bundled executable helpers during integration checks; it does not disable networking for the entire Windows runner.

## Component rights and activation

Include the corresponding Klei Kodesh, Hspell and ShiurPlayer source archives and all existing notices. Their existing component rights remain intact; no new GPL/AGPL dependency is added. Source archives remain available in the installed payload directory and in the build artifacts.

Commercial activation covers Suite-owned code/services only. See [the offline design and remaining release gates](../licensing/DESIGN.md). Review candidates explicitly show unactivated status and do not enforce activation. Do not ship production enforcement without configured public authority keys, secure office issuance and supported-hardware validation. The independent apps and existing files are never locked by Suite activation.

No workflow publishes an app release or changes an update feed. Production Authenticode signing, approved issuer configuration and final human acceptance remain release gates. `payloads-baseline.json` preserves the historical published-release inventory; it is not used to fetch moving release binaries into candidates. Use the generated candidate inventory for actual USB size and payload hashes. A 4 GB USB drive is a practical minimum; check the built output before distribution.
