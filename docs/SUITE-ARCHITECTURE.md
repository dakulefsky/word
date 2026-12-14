# Desktop Suite — Architecture and Product Direction

Status: installable review candidate; automated combined Windows validation has passed. Production release gates remain.
Product name: **Sefer Suite**.

## Current implementation

Suite Home now provides local application discovery, English/Hebrew RTL, settings recovery and guarded document/PDF handoff. All three app branches have visible one-click app shortcuts; running apps reuse their existing windows, and Ktav returns to its last active editor. Direct switches keep Home out of the way. The apps remain independently usable.

The combined installer packages pinned app builds and corresponding component sources, supports component selection, and checks running apps and installed versions before replacement. Actual Windows tests have passed component selection, all three app versions, running-window switching, repair, post-uninstall independent startup and data preservation. The installer also has a native checkbox Back/Next regression. See [installer behavior and limits](../suite/installer/README.md).

The user confirmed that commercial licensing covers Suite-owned code/services while existing component rights remain intact. Offline activation uses consent-based device binding and the working office-issued purchase/request/response model. Review builds explicitly remain unactivated with enforcement disabled. Production signing, issuer configuration and hardware acceptance remain release gates. See [activation design](../suite/licensing/DESIGN.md).

## Product definition

The Suite is a coordinated Windows desktop product containing three independently usable applications:

1. **ShiurPlayer** — local shiur/audio library, playback, saved listening positions, collections, and optional offline speech enhancement.
2. **Ktav (כתב)** — Hebrew-first word processor for Hebrew, Rabbinic Aramaic, and bilingual Torah writing.
3. **Otzar Seforim (אוצר הספרים)** — offline-first PDF study reader, sefer navigation, annotations, and local Hebrew/Rashi OCR.

The Suite adds a common home/launcher, consistent visual identity, app switching, installation, licensing, and release coordination. It does not combine the applications into one process or rewrite their internal engines.

## Non-negotiable product principles

- **Keep the apps independent.** Each application must continue to launch, work, and close without the Suite Home process.
- **Offline first.** Reading, writing, playback, OCR, and local data must not require an internet connection. Network access is limited to explicitly requested activation/update operations and other existing opt-in behavior.
- **Preserve existing data.** Do not move, rename, merge, or reinterpret the apps' existing user-data directories as part of the Suite rollout.
- **Do not replace working engines.** Keep ShiurPlayer's Python/Tk runtime, Ktav's Electron/React runtime, and Otzar Seforim's Electron reader runtime.
- **No forced cloud account or cloud sync.** The Suite Home is a local Windows application.
- **Preserve each app's specialist workflow.** Shared chrome must not flatten the audio player, writing canvas, or sefer reading/OCR interface into one generic UI.
- **Ship in reviewable stages.** The first Suite release must be able to install and launch the existing apps before any cross-app data integration is attempted.

## Application boundaries and existing data

| Application | Runtime | Existing local data / behavior to preserve |
|---|---|---|
| Ktav | Electron + React/Vite | Ktav documents, workspace settings, backups, and recovery remain under the existing Ktav user-data profile. Keep the Otzaria bridge non-blocking at startup. |
| Otzar Seforim | Electron + HTML/JS | PDFs remain in the user's chosen locations. Notes, bookmarks, highlights, pins, reading preferences, and study metadata remain in the existing Otzar Seforim profile. Preserve offline OCR and the metadata/bookmark-based contents approach; do not reintroduce a full OCR text index. |
| ShiurPlayer | Python/Tk + bundled Windows runtime | Audio remains in the user's selected folders. Listening positions, collections, bookmarks, and preferences remain in the existing ShiurPlayerStandalone profile. Preserve the separate enhanced-audio cache and the existing player update channel. |

The Suite may keep its own small local index of app installation paths, versions, pinned shortcuts, and items explicitly opened from Suite Home. It must not silently crawl personal folders or duplicate app databases.

## Suite Home experience

Suite Home is a small, fast Windows launcher, not a replacement desktop shell.

### Home
- Three prominent application tiles, each with its own icon, name, and one-line purpose.
- Primary action opens the app; a secondary action can open a supported file/folder in that app.
- A compact "Continue where you left off" area for items the user explicitly opened through Suite Home.
- Clear installed / unavailable state for each application.
- No advertising, web feed, sign-in wall, or online-only content.

### Navigation
- Home
- Applications
- Updates
- License
- Settings

### App switching
- A consistent "Suite" app-switcher entry in each application's existing menu/header.
- Switching launches or focuses the target app; it never embeds one app's window inside another.
- Pass file paths only through documented command-line/open-file interfaces. Validate file extensions and paths in the receiving app.
- If a target app is not installed, explain that plainly and offer to open its installer only when available.

### Shared recent items
- Start with items opened through Suite Home; do not scrape internal histories.
- Add opt-in app-reported recent items later, using a small versioned local IPC contract.
- Keep the original document, PDF, or audio file where it already lives. The Suite stores references, not copies.

## Visual system

Ktav remains the visual reference, as previously selected. `suite/suite-theme.json` is the canonical design contract; the three apps mirror these values in their native CSS/Python theme implementations because they use different UI frameworks. It is not yet a runtime-shared package.

- Cool light workspace background, white panels, dark ink, quiet borders, and restrained navy accent.
- Plus Jakarta Sans / Segoe UI for interface text.
- Existing Hebrew typography remains app-specific: Ktav's chosen Hebrew typefaces, Otzar's reading fonts, and ShiurPlayer's current font behavior are not forcibly replaced.
- Shared window chrome, buttons, focus states, menus, dialogs, spacing, and icon weight should feel related.
- Preserve app-specific reading paper, editor paper, and audio playback surfaces.
- Dark mode should use a coordinated dark shell while respecting each app's specialist content surface.
- Suite Home supports English and Hebrew, persists the choice locally, and switches to a true right-to-left layout for Hebrew.

## Integration contract

The per-user combined installer writes `suite-installation.json` in its installation directory. This receipt records:

- Suite manifest schema version.
- Installed application IDs: `shiur-player`, `ktav`, `otzar-seforim`.
- Resolved executable paths and installed versions.
- Install/repair metadata, not user documents or personal content.

Each application may optionally register its location/version during install or update. Suite Home must also support a safe discovery fallback for older standalone installations. Never assume a hard-coded install path is the only valid location.

The packaged Suite Home registers the Windows protocol `sefer-suite://home`. App menu/header shortcuts use this operating-system protocol to focus the launcher; they do not depend on a local HTTP server.

The first integration contract should support only:
1. detect installed app;
2. launch or focus app;
3. open a validated Ktav document or PDF through the target app's existing command-line file-open behavior;
4. report version and update availability.

The current Suite Home implements Ktav document and PDF handoff. ShiurPlayer folder handoff is deferred until the player can reliably forward a folder request to an already-running instance.

Do not introduce a background service unless a concrete feature requires one. Prefer a short-lived launcher/IPC request over a permanently running process.

## Installer and licensing

The intended commercial model already selected for this product is:

- Perpetual purchase.
- License bound to one computer.
- No computer replacement or license transfer.
- Dealer and end-user activation steps.
- USB distribution with one computer per purchase; repair and reinstall on unchanged hardware are allowed.
- Major feature updates are not included; eligible bug fixes are the supported update scope.

The Suite installer should present one clear setup experience and install the three existing applications from verified, version-pinned payloads. It should support repair and show which components are installed. It must preserve user data on repair and uninstall.

A USB file by itself cannot reliably enforce single use. Enforce the one-computer entitlement with a signed machine-bound license and a controlled activation/redemption record. The activation flow must be designed for the intended offline/dealer workflow before code is added. Do not invent a hardware fingerprint or collect device identifiers until the privacy and recovery behavior are documented.

Keep each app's current updater working during the first Suite release:
- Ktav has its own GitHub Releases updater.
- Otzar Seforim has its own GitHub Releases updater.
- ShiurPlayer's public/community update feed currently lives in the ShiurListener repository, not the ShiurPlayer development repository.

Do not redirect, merge, or silently replace those channels as part of the first launcher work. A later Suite update screen can display eligible bug-fix updates while delegating downloads/installations to the existing verified updater paths.

## Combined installer baseline

The current published application releases, exact asset hashes, corresponding-source requirements, and USB sizing are documented in `suite/installer/README.md` and `suite/installer/payloads-baseline.json`. Those releases predate the pending Suite Home shortcuts and are planning references only; they must be refreshed after coordinated app releases.

## Delivery phases (original roadmap; current status above)

### Phase 0 — foundation (this document)
- Confirm the product boundaries, existing app identities, common theme, local-data rules, and release-channel constraints.

### Phase 1 — Suite Home prototype
- Build a lightweight Windows launcher with the shared theme.
- Detect and launch each existing app.
- Add clear installed/unavailable states and basic settings.
- No changes to document formats, OCR engines, audio engine, or app databases.

### Phase 2 — app switcher and file handoff
- All three branches provide Home and direct app-switch shortcuts using the guarded `sefer-suite` protocol.
- Finish review and Windows validation of the three app-switcher entries.
- Add validated file-open handoff commands.
- Test duplicate launches, missing apps, paths with Hebrew characters/spaces, and large files.

### Phase 3 — combined installer
- Bundle the exact verified installers/runtime payloads.
- Test clean install, partial component selection, repair, uninstall, upgrades, and data preservation on clean Windows machines.
- Retain each app's standalone installer as a supported recovery path.

### Phase 4 — license and bug-fix update coordination
- Implement the signed, machine-bound license only after the dealer/offline activation flow is approved.
- Show only updates covered by the purchased license.
- Keep app-specific update verification and rollback behavior.

### Phase 5 — optional shared workspace
- Only after the launcher is stable, add opt-in recent items and cross-app handoff.
- Do not add cloud sync or automatic file migration.

## Acceptance criteria

- Each app still launches and works without Suite Home.
- Suite Home launches each installed app and reports a missing app accurately.
- Closing Suite Home never closes an app that it launched.
- No app waits for another app or a shared service during startup.
- Existing documents, PDFs, OCR preferences, annotations, audio paths, listening positions, and backups survive Suite install/repair/uninstall.
- Core workflows work with the network disabled.
- Update checks are explicit, failures are translated into plain language, and no feature update is silently installed.
- All three apps share the Suite identity without sacrificing their specialist layouts.
